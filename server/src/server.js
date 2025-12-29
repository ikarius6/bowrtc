const fs = require("fs");
const express = require('express');
const http = require("http");
const https = require("https");
const socketIo = require('socket.io');
const mediasoup = require('mediasoup');
require('dotenv').config();

const app = express();
let server;
const MAX_ROOM_SIZE = process.env.MAX_ROOM_SIZE || 8;
const SECRET_KEY = process.env.SECRET_KEY || 'default-secret-key';

if (process.env.NODE_ENV === "production") {
  // Running on the server with HTTPS
  const options = {
    key: fs.readFileSync( process.env.KEY_PATH ),
    cert: fs.readFileSync( process.env.CERT_PATH ),
  };
  server = https.createServer(options, app);
} else {
  // Running on localhost with HTTP
  server = http.createServer(app);
}

// Configure Socket.IO with CORS
const io = socketIo(server, {
  cors: {
    origin: process.env.ORIGIN || "http://localhost:4321",
    methods: ["GET", "POST"],
    allowedHeaders: ["mediasoup-client"],
    credentials: true
  }
});

// MediaSoup components
let worker;
let router;
const mediaCodecs = [
  {
    kind: 'audio',
    mimeType: 'audio/opus',
    clockRate: 48000,
    channels: 2,
    parameters: {
      // Critical latency optimizations
      useinbandfec: 0,    // Disable FEC (better latency, trade-off: less packet loss recovery)
      usedtx: 0,           // Disable DTX (continuous transmission)
      // Quality parameters
      opusStereo: 1,       // Preserve stereo imaging
      maxaveragebitrate: 128000  // Higher quality for music (adjust based on needs)
    }
  },
  {
    kind: 'video',
    mimeType: 'video/VP8',
    clockRate: 90000,
    parameters: {
      // Reduce video bandwidth consumption
      'x-google-start-bitrate': 500,  // Initial bandwidth (kbps)
      'x-google-min-bitrate': 300,    // Minimum bandwidth (kbps)
      'x-google-max-bitrate': 1500    // Maximum bandwidth (kbps)
    }
  }
];

// Global state tracking
const activeProducers = new Map();     // producerId -> producer
const producerUserMap = new Map();     // producerId -> userId
const rooms = new Map();               // roomId -> Set of sockets

// Create MediaSoup worker and router
(async () => {
  try {
    worker = await mediasoup.createWorker({
      logLevel: 'warn',
      rtcMinPort: 10000,
      rtcMaxPort: 10100,
      // Enhanced congestion control (BWE for audio priority)
      sctpSettings: {
        congestionControl: 'bwe'  // Bandwidth Estimation algorithm
      }
    });

    worker.on('died', () => {
      console.error('MediaSoup Worker died');
      process.exit(1);
    });

    router = await worker.createRouter({ 
      mediaCodecs,
      // Enable pipe transport optimization for audio
      appData: {
        pipe: true  // Reduces processing for multicast scenarios
      }
    });
    console.log('MediaSoup router ready');
  } catch (error) {
    console.error('MediaSoup initialization failed:', error);
  }
})();

// WebRTC transport creation helper
const createWebRtcTransport = async () => {
  try {
    const transport = await router.createWebRtcTransport({
      listenIps: [{ 
        ip: '0.0.0.0',
        announcedIp: process.env.ANNOUNCED_IP || '127.0.0.1'
      }],
      enableUdp: true,
      // enableTcp: true,
      preferUdp: true,
      initialAvailableOutgoingBitrate: 1000000,
      iceServers: [
        {
          urls: [
            'stun:stun.l.google.com:19302',
            'stun:stun1.l.google.com:19302'
          ]
        },
        // Add TURN server if needed:
        /*
        {
          urls: 'turn:your-turn-server.com:3478',
          username: 'your-username',
          credential: 'your-password'
        }
        */
      ]
    });

    transport.on('dtlsstatechange', (dtlsState) => {
      if (dtlsState === 'closed') transport.close();
    });

    transport.on('icegatheringstatechange', (iceState) => {
      console.log(`ICE gathering state: ${iceState}`);
    });

    return transport;

  } catch (error) {
    console.error('Transport creation failed:', error);
    throw error;
  }
};

// Socket.IO connection handler
io.on('connection', (socket) => {
  console.log('New connection:', socket.id);

  // Initialize socket state
  socket.transports = new Map();
  socket.producers = new Map();

  // Helper function to setup transport parameters for a user
  const setupUserTransports = async (socket) => {
    try {
      // Create transports for this client
      const audioTransport = await createWebRtcTransport();
      const videoTransport = await createWebRtcTransport();
      const consumerTransport = await createWebRtcTransport();
      
      // Mark consumer transport
      consumerTransport.appData.role = 'consumer';
      
      // Store transports
      socket.transports.set(audioTransport.id, audioTransport);
      socket.transports.set(videoTransport.id, videoTransport);
      socket.transports.set(consumerTransport.id, consumerTransport);
      
      // Return transport parameters
      return {
        routerRtpCapabilities: router.rtpCapabilities,
        audioTransportParams: {
          id: audioTransport.id,
          iceParameters: audioTransport.iceParameters,
          iceCandidates: audioTransport.iceCandidates,
          dtlsParameters: audioTransport.dtlsParameters
        },
        videoTransportParams: {
          id: videoTransport.id,
          iceParameters: videoTransport.iceParameters,
          iceCandidates: videoTransport.iceCandidates,
          dtlsParameters: videoTransport.dtlsParameters
        },
        consumerTransportParams: {
          id: consumerTransport.id,
          iceParameters: consumerTransport.iceParameters,
          iceCandidates: consumerTransport.iceCandidates,
          dtlsParameters: consumerTransport.dtlsParameters
        }
      };
    } catch (error) {
      console.error('Transport setup error:', error);
      throw error;
    }
  };

  // Generate a random room ID
  const generateRoomId = () => {
    // Generate a random string of 6 alphanumeric characters
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  };

  // Create room handler
  socket.on('createRoom', async ({ username }, callback) => {
    try {
      // Generate a unique room ID
      let roomId = generateRoomId();
      while (rooms.has(roomId)) {
          roomId = generateRoomId();
      }
      
      rooms.set(roomId, {
        users: new Map([[socket.id, username]]),
        count: 1
      });
      
      // Setup transports
      const transportParams = await setupUserTransports(socket);
      
      // Join the room
      socket.roomId = roomId;
      socket.username = username;
      socket.join(roomId);
      
      console.log(`User ${username} created and joined room ${roomId}`);
      
      // Return room ID and transport parameters to client
      callback({
        roomId,
        ...transportParams
      });
    } catch (error) {
      console.error('Create room error:', error);
      callback({ 
        error: true, 
        code: 'CREATE_FAILED',
        message: error.message 
      });
    }
  });

  // Join room handler (refactored)
  socket.on('joinRoom', async ({ roomId, username }, callback) => {
    try {
      // Check if room exists
      if (!rooms.has(roomId)) {
        return callback({ 
          error: true, 
          code: 'ROOM_NOT_FOUND',
          message: 'Room not found' 
        });
      }

      // Check if room is full
      const room = rooms.get(roomId);
      if (room.count >= MAX_ROOM_SIZE) {
        return callback({ 
          error: true, 
          code: 'ROOM_FULL',
          message: `Room is full (max ${MAX_ROOM_SIZE} users)`
        });
      }

      room.users.set(socket.id, username);
      room.count++;
      
      // Setup transports
      const transportParams = await setupUserTransports(socket);
      
      // Join the room
      socket.roomId = roomId;
      socket.username = username;
      socket.join(roomId);
      
      console.log(`User ${username} joined room ${roomId}`);
      
      // Notify other users in the room that someone joined
      const systemMessage = {
        userId: 'system',
        username: 'System',
        text: `${username} has joined the room`,
        timestamp: new Date().toISOString()
      };
      io.to(roomId).emit('chatMessage', systemMessage);
      
      // Return transport parameters to client
      callback(transportParams);
    } catch (error) {
      console.error('Join room error:', error);
      callback({ 
        error: true, 
        code: 'JOIN_FAILED',
        message: error.message 
      });
    }
  });

  // Producer creation handler
  socket.on('createProducer', async ({ transportId, kind, rtpParameters }, callback) => {
    try {
      // 1. Validate incoming parameters
      if (!transportId || !kind || !rtpParameters) {
        throw new Error('Missing required parameters');
      }

      // 2. Get transport with enhanced logging
      const transport = socket.transports.get(transportId);
      if (!transport) {
        console.error('Transport not found:', {
          transportId,
          availableTransports: Array.from(socket.transports.keys())
        });
        throw new Error(`Transport ${transportId} not found`);
      }

      // 3. Validate RTP parameters format
      if (!rtpParameters.codecs || !rtpParameters.encodings) {
        console.error('Invalid RTP parameters structure:', rtpParameters);
        throw new Error('Malformed RTP parameters');
      }

      // 4. Create producer with error context
      const producer = await transport.produce({ 
        kind,
        rtpParameters 
      }).catch(error => {
        console.error('Produce failed:', {
          transportId,
          kind,
          rtpParameters: JSON.stringify(rtpParameters, null, 2),
          error: error.message
        });
        throw new Error(`Media production failed: ${error.message}`);
      });

      // 5. Track producer with existence check
      if (activeProducers.has(producer.id)) {
        console.warn('Producer already exists:', producer.id);
      }
      
      activeProducers.set(producer.id, producer);
      socket.producers.set(producer.id, producer);

      // 6. Standardized success response
      const response = { 
        success: true, 
        id: producer.id,
        kind: producer.kind
      };
      
      typeof callback === 'function' && callback(response);
      return response;

    } catch (error) {
      // 7. Structured error response
      const errorResponse = {
        error: true,
        code: 'PRODUCER_CREATION_FAILED',
        message: error.message,
        details: {
          transportId,
          kind,
          timestamp: new Date().toISOString()
        }
      };

      console.error('Producer creation error:', errorResponse);
      typeof callback === 'function' && callback(errorResponse);
      return errorResponse;
    }
  });

  // New producers announcement
  socket.on('newProducers', ({ audioProducerId, videoProducerId }) => {
    // Get room ID from socket (stored during joinRoom)
    const roomId = socket.roomId;
    if (!roomId) {
      console.error('No room ID found for socket:', socket.id);
      return;
    }
  
    // Map producers to user
    producerUserMap.set(audioProducerId, { 
      userId: socket.id,
      mediaType: 'audio',
      enabled: true
    });
    producerUserMap.set(videoProducerId, { 
      userId: socket.id, 
      mediaType: 'video',
      enabled: true
    });
  
    // Broadcast to room (excluding sender)
    socket.to(roomId).emit('newProducer', { 
      producerId: audioProducerId,
      userId: socket.id,
      username: socket.username,
      mediaType: 'audio'
    });
    
    socket.to(roomId).emit('newProducer', { 
      producerId: videoProducerId,
      userId: socket.id,
      username: socket.username,
      mediaType: 'video'
    });
  });

  // Get existing producers
  socket.on('getProducers', (callback) => {
    const producers = Array.from(activeProducers.keys()).map(producerId => {
      const producerInfo = producerUserMap.get(producerId);
      if (!producerInfo) return null;
      
      const userSocket = io.sockets.sockets.get(producerInfo.userId);

      return {
        producerId,
        userId: producerInfo.userId,
        mediaType: producerInfo.mediaType,
        username: userSocket?.username || 'Disconnected User',
        enabled: producerInfo.enabled
      }
    }).filter(Boolean); // Filter out null values

    callback(producers);
  });

  // Consumer creation handler
  socket.on('createConsumer', async ({ producerId, rtpCapabilities }, callback) => {
    try {
      // 1. Validate required parameters
      if (!producerId) {
        throw new Error('Missing producerId or rtpCapabilities');
      }

      // 2. Find producer with detailed logging
      const producer = activeProducers.get(producerId);
      if (!producer) {
        console.error('Producer lookup failed:', {
          producerId,
          activeProducers: Array.from(activeProducers.keys())
        });
        throw new Error(`Producer ${producerId} not found`);
      }
      
      // 3. Get user association
      const userId = producerUserMap.get(producerId)?.userId;
      if (!userId) {
        console.error('User mapping missing for producer:', producerId);
        throw new Error('User association not found');
      }

      // 4. Find consumer transport explicitly
      const consumerTransport = Array.from(socket.transports.values())
        .find(t => t.appData.role === 'consumer');

      if (!consumerTransport) {
        console.error('Consumer transport missing for:', socket.id);
        throw new Error('No available consumer transport');
      }

      // 5. Validate client capabilities
      if (!router.canConsume({
        producerId,
        rtpCapabilities
      })) {
        console.error('Client cannot consume:', {
          producerId,
          clientCaps: rtpCapabilities,
          routerCaps: router.rtpCapabilities
        });
        throw new Error('Client RTP capabilities incompatible');
      }

      // 6. Create consumer with timeout
      const consumer = await Promise.race([
        consumerTransport.consume({
          producerId,
          rtpCapabilities,
          paused: false
        }),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Consumer creation timeout')), 5000)
        )
      ]);


      // 7. Track consumer
      if (!socket.consumers) socket.consumers = new Map();
      socket.consumers.set(consumer.id, consumer);

      // 8. Success response
      callback({
        id: consumer.id,
        userId,
        kind: consumer.kind,
        rtpParameters: consumer.rtpParameters,
        producerId: consumer.producerId
      });
    } catch (error) {
      console.error('Consumer creation failed:', {
        error: error.message,
        producerId,
        socket: socket.id
      });
      
      callback({
        error: true,
        code: 'CONSUMER_FAILURE',
        message: error.message
      });
    }
  });

  socket.on('resumeConsumer', async ({ consumerId }) => {
    const consumer = socket.consumers?.get(consumerId);
    if (consumer) await consumer.resume();
  });

  // Transport connection handler
  socket.on('connectTransport', async ({ transportId, dtlsParameters }, callback) => {
    try {
      const transport = socket.transports.get(transportId);
      if (!transport) {
        throw new Error(`Transport ${transportId} not found`);
      }

      await transport.connect({ dtlsParameters });
      
      // Success case - call callback without arguments
      callback && callback();
    } catch (error) {
      // Error case - pass error object
      callback && callback({ 
        error: true,
        message: error.message 
      });
    }
  });

  // Chat message handler
  socket.on('sendChatMessage', (messageData) => {
    const { roomId, userId, username, text, timestamp } = messageData;
    
    // Validate the message data
    if (!roomId || !text || !username) {
      return;
    }
    
    console.log(`Chat message from ${username} in room ${roomId}: ${text}`);
    
    // Create message object
    const chatMessage = {
      userId,
      username,
      text,
      timestamp
    };
    
    // Broadcast the message to all other users in the room
    socket.to(roomId).emit('chatMessage', chatMessage);
  });

  // Existing disconnect handler (network-level disconnect)
  socket.on('disconnect', () => {
    handleLeaveCleanup(socket); // Extract common cleanup logic
  });

  // New voluntary leave handler (user-initiated leave)
  socket.on('leaveRoom', ({ roomId }) => {
    handleLeaveCleanup(socket, roomId);
  });

  // When a client requests a media state change
  socket.on('mediaStateChange', (data) => {
    const { userId, kind, enabled, roomId } = data;

    // Broadcast to ALL clients in the room (including sender)
    io.in(roomId).emit('mediaStateChange', {
      userId,
      kind,
      enabled
    });

    // If using mediasoup, handle producer pausing/resuming
    const producerId = getProducerForUser(userId, kind);
    const producer = activeProducers.get(producerId)
    producerUserMap.get(producerId).enabled = enabled;

    if (producer) {
      if (enabled) {
        producer.resume();
      } else {
        producer.pause();
      }
    }
  });

  function getProducerForUser(userId, mediaType) {
    for (const [producerId, data] of producerUserMap.entries()) {
      if (data.userId === userId && data.mediaType === mediaType) {
        return producerId; // Return the first matching producerId
      }
    }
    return null; // Return null if no match is found
  }

  // Shared cleanup function
  function handleLeaveCleanup(socket, roomId) {
    const actualRoomId = roomId || socket.roomId;

    // Transport cleanup
    if (socket.transports) {
      socket.transports.forEach(transport => transport.close());
      socket.transports.clear();
    }

    // Producer cleanup
    if (socket.producers) {
      socket.producers.forEach(producer => {
        activeProducers.delete(producer.id);
        producerUserMap.delete(producer.id);
        producer.close();
      });
      socket.producers.clear();
    }

    // Consumer cleanup
    if (socket.consumers) {
      socket.consumers.forEach(consumer => consumer.close());
      socket.consumers.clear();
    }

    // Room cleanup
    for (const [roomId, room] of rooms.entries()) {
      if (room.users.has(socket.id)) {
          room.users.delete(socket.id);
          room.count--;
          
          if (room.count === 0) {
              rooms.delete(roomId);
          }
          break;
      }
    }

    // Room management
    if (actualRoomId) {
      // Notify other users in the room that someone left
      const systemMessage = {
        userId: 'system',
        username: 'System',
        text: `${socket.username} has left the room`,
        timestamp: new Date().toISOString()
      };
      socket.to(actualRoomId).emit('chatMessage', systemMessage);

      socket.leave(actualRoomId);
      socket.broadcast.to(actualRoomId).emit('userLeft', { userId: socket.id, username: socket.username });
      delete socket.username;
      delete socket.roomId;
    }
  }
});

// Add middleware for API authentication
const authenticateRequest = (req, res, next) => {
  const providedKey = req.headers['x-secret-key'] || req.query.secretKey;
  
  if (!providedKey || providedKey !== SECRET_KEY) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized access'
    });
  }
  
  next();
};

// API endpoint to get rooms data
app.get('/api/rooms', authenticateRequest, (req, res) => {
  try {
    const roomsData = {};
    
    rooms.forEach((room, roomId) => {
      const users = Array.from(room.users.entries()).map(([userId, username]) => {
        return { userId, username };
      });
      
      roomsData[roomId] = {
        count: room.count,
        users: users
      };
    });
    
    res.json({
      success: true,
      rooms: roomsData
    });
  } catch (error) {
    console.error('Error serving rooms data:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

// Start server
const port = process.env.SERVER_PORT || 3000;
server.listen(port, () => {
  console.log(`Server running on port ${port}`);
});