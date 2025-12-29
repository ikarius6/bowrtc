import React, { useState, useEffect, useRef } from 'react';
import * as mediasoupClient from 'mediasoup-client';
import { io } from 'socket.io-client';
import StreamManager from '../services/StreamManager';
import VideoRoom from './VideoRoom';
import JoinForm from './JoinForm';

const App = () => {
  // State variables
  const [isConnected, setIsConnected] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [localStream, setLocalStream] = useState(null);
  const [currentRoomId, setCurrentRoomId] = useState('');
  const [currentUsername, setCurrentUsername] = useState('');
  const [error, setError] = useState('');

  // Refs for persistent values across renders
  const socketRef = useRef(null);
  const deviceRef = useRef(null);
  const streamManagerRef = useRef(null);
  const consumerTransportRef = useRef(null);
  const audioProducerRef = useRef(null);
  const videoProducerRef = useRef(null);
  const localStreamRef = useRef(null);
  const audioTransportRef = useRef(null);
  const videoTransportRef = useRef(null);

  // Initialize socket connection and stream manager
  useEffect(() => {
    socketRef.current = io(import.meta.env.PUBLIC_SOCKET_URL);
    streamManagerRef.current = new StreamManager();

    // Handle user disconnections
    socketRef.current.on('userLeft', ({ userId, username }) => {
      console.log('userLeft', userId, username);
      removeParticipant(userId);
    });

    // Handle new participants
    socketRef.current.on('newProducer', ({ producerId, userId, username, mediaType }) => {
      // Create consumer for new participant, with enabled state set to true
      createConsumer(producerId, userId, username, mediaType, true);
    });

    // Score?

    // Cleanup on component unmount
    return () => {
      if (audioProducerRef.current) audioProducerRef.current.close();
      if (videoProducerRef.current) videoProducerRef.current.close();
      
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(track => track.stop());
      }
      
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  // Add participant with stream
  const addParticipant = (userId, username, stream, isLocal = false, mediaStates = {}) => {
    setParticipants(prevParticipants => {
      // Check if participant already exists
      const existingIndex = prevParticipants.findIndex(p => p.userId === userId);
      
      if (existingIndex >= 0) {
        // Update existing participant with new stream
        const updatedParticipants = [...prevParticipants];
        updatedParticipants[existingIndex] = {
          ...updatedParticipants[existingIndex],
          stream: stream,
          // Update media states if provided, otherwise keep existing
          isCameraEnabled: mediaStates.hasOwnProperty('isCameraEnabled') 
            ? mediaStates.isCameraEnabled 
            : updatedParticipants[existingIndex].isCameraEnabled,
          isMicrophoneEnabled: mediaStates.hasOwnProperty('isMicrophoneEnabled')
            ? mediaStates.isMicrophoneEnabled
            : updatedParticipants[existingIndex].isMicrophoneEnabled
        };
        return updatedParticipants;
      } else {
        // Add new participant
        return [...prevParticipants, {
          userId,
          username,
          stream,
          isLocal,
          isCameraEnabled: mediaStates.isCameraEnabled ?? true,
          isMicrophoneEnabled: mediaStates.isMicrophoneEnabled ?? true
        }];
      }
    });
  };

  // Remove participant
  const removeParticipant = (userId) => {
    setParticipants(prevParticipants => 
      prevParticipants.filter(p => p.userId !== userId)
    );
  };

  const handleLeaveRoom = () => {
    console.log('handleLeaveRoom - Performing cleanup');

    // Close producers
    if (audioProducerRef.current) {
      audioProducerRef.current.close();
      audioProducerRef.current = null;
    }
    if (videoProducerRef.current) {
      videoProducerRef.current.close();
      videoProducerRef.current = null;
    }

    // Close transports
    if (audioTransportRef.current) {
      audioTransportRef.current.close();
      audioTransportRef.current = null;
    }
    if (videoTransportRef.current) {
      videoTransportRef.current.close();
      videoTransportRef.current = null;
    }
    if (consumerTransportRef.current) {
      consumerTransportRef.current.close();
      consumerTransportRef.current = null;
    }

    // Stop local media tracks
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => track.stop());
      localStreamRef.current = null;
      setLocalStream(null); // Clear local stream state
    }

    // Clear stream manager tracks
    streamManagerRef.current.removeAllTracks();

    // Notify server to clean up
    if (currentRoomId) {
      socketRef.current.emit('leaveRoom', { roomId: currentRoomId });
    }

    // Reset device and state
    deviceRef.current = null;
    setParticipants([]);
    setCurrentRoomId('');
    setCurrentUsername('');
    setIsConnected(false);
  };

  // Common function to set up media connection after joining/creating a room
  const setupMediaConnection = async (params, username) => {
    try {
      // Initialize device
      deviceRef.current = new mediasoupClient.Device();
      await deviceRef.current.load({ routerRtpCapabilities: params.routerRtpCapabilities });

      // Create producer transports
      audioTransportRef.current = deviceRef.current.createSendTransport(params.audioTransportParams);
      videoTransportRef.current = deviceRef.current.createSendTransport(params.videoTransportParams);

      // Create consumer transport
      consumerTransportRef.current = deviceRef.current.createRecvTransport(params.consumerTransportParams);

      // Unified connection handler
      const createConnectionHandler = (transport) => {
        return async ({ dtlsParameters }, callback, errback) => {
          console.log('emit connectTransport');
          socketRef.current.emit(
            'connectTransport',
            {
              transportId: transport.id,
              dtlsParameters
            },
            (response) => {
              if (response?.error) {
                errback(new Error(response.message));
              } else {
                callback();
              }
            }
          );
        };
      };

      const getUserMediaWithFallback = async () => {
        try {
          // First try to get both audio and video
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              latency: 0.01,
              echoCancellation: false,
              autoGainControl: false,
              noiseSuppression: false
            },
            video: true
          });
          return { stream, hasVideo: true };
        } catch (error) {
          console.log('Failed to get video, falling back to audio only:', error);
          
          // If video fails, try audio only
          try {
            const audioOnlyStream = await navigator.mediaDevices.getUserMedia({
              audio: {
                latency: 0.01,
                echoCancellation: false,
                autoGainControl: false,
                noiseSuppression: false
              },
              video: false
            });
            return { stream: audioOnlyStream, hasVideo: false };
          } catch (audioError) {
            // If even audio fails, we have a problem
            console.error('Failed to get audio:', audioError);
            throw new Error('Cannot access microphone. Microphone access is required to join a room.');
          }
        }
      };
    
      // Assign handlers with proper transport references
      audioTransportRef.current.on('connect', createConnectionHandler(audioTransportRef.current));
      videoTransportRef.current.on('connect', createConnectionHandler(videoTransportRef.current));
      consumerTransportRef.current.on('connect', createConnectionHandler(consumerTransportRef.current));

      // Handle producer creation
      const createProduceHandler = (transport) => 
        async ({ kind, rtpParameters }, callback, errback) => {
          console.log('emit createProducer');
          socketRef.current.emit(
            'createProducer',
            { 
              transportId: transport.id, 
              kind, 
              rtpParameters 
            },
            (response) => {
              if (response.error) {
                // Handle structured error
                console.error('Producer failed:', response.code, response.message);
                errback(new Error(`${response.code}: ${response.message}`));
              } else {
                // Handle success
                callback({ id: response.id });
              }
            }
          );
        };
      
      // Assign handlers with specific transports
      audioTransportRef.current.on('produce', createProduceHandler(audioTransportRef.current));
      videoTransportRef.current.on('produce', createProduceHandler(videoTransportRef.current));

      // Get local media stream
      const { stream, hasVideo } = await getUserMediaWithFallback();
      
      localStreamRef.current = stream;
      setLocalStream(stream);

      // Add local participant with stream
      addParticipant(socketRef.current.id, username, stream, true, {isCameraEnabled: hasVideo});

      // Create producers
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) throw new Error('No audio track available');
      audioProducerRef.current = await audioTransportRef.current.produce({
        track: audioTrack,
        appData: { mediaType: 'audio' },
        encodings: [{ 
          maxBitrate: 128000,
          priority: 'high', // WebRTC native prioritization
          networkPriority: 'high',
          dtx: false // Disable DTX (continuous transmission)
        }],
        codecOptions: {
          opusStereo: 1,           // Force stereo preservation
          opusPtime: 5,            // Aggressive 5ms packetization (vs default 20ms)
          useinbandfec: 0,         // Disable FEC for lower latency
          usedtx: 0                // Double-disable DTX (both encoding and codec level)
        }
      });

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) { // optional check for video track
        videoProducerRef.current = await videoTransportRef.current.produce({
          track: videoTrack,
          appData: { mediaType: 'video' },
          encodings: [{
            maxBitrate: 500000,       // Reduced from 2.5Mbps to 500kbps
            priority: 'low',
            networkPriority: 'low',
            scalabilityMode: 'L1T3'  // Temporal scalability for bandwidth adaptation
          }],
          codecOptions: {
            videoGoogleStartBitrate: 150,  // Lower initial bitrate (150kbps)
            videoGoogleMaxBitrate: 500,
            videoGoogleMinBitrate: 100
          }
        });
      }

      // Notify server about new producers
      console.log('emit newProducers');
      socketRef.current.emit('newProducers', {
        audioProducerId: audioProducerRef.current.id,
        videoProducerId: videoProducerRef.current?.id || null
      });

      // Setup consumers for existing participants
      console.log('emit getProducers');
      socketRef.current.emit('getProducers', (producers) => {
        producers.forEach(({ producerId, userId, username, mediaType, enabled }) => {
          createConsumer(producerId, userId, username, mediaType, enabled);
        });
      });
      
      setIsConnected(true);
      
      return true;
    } catch (error) {
      console.error('Media connection setup error:', error);
      return false;
    }
  };

  // New function for creating a room
  const handleCreateRoom = async ({ username }) => {
    try {
      console.log('emit createRoom');
      socketRef.current.emit('createRoom', { username }, async (response) => {
        if (response.error) {
          console.error('Room creation error:', response.message);
          return;
        }
        
        const { roomId, ...params } = response;
        const success = await setupMediaConnection(params, username);
        
        if (success) {
          setCurrentRoomId(roomId);
          setCurrentUsername(username);
          // You could add additional logic specific to room creation here
        }
      });
    } catch (error) {
      console.error('Create room error:', error);
    }
  };

  // Refactored function for joining an existing room
  const handleJoinRoom = async ({ username, roomId }) => {
    try {
      setError('');
      console.log('emit joinRoom');
      socketRef.current.emit('joinRoom', { roomId, username }, async (response) => {
        if (response.error) {
          setError(response.message); // Set error from server response
          return; //new Error(response.message);
        }
        
        const success = await setupMediaConnection(response, username);
        
        if (success) {
          setCurrentRoomId(roomId);
          setCurrentUsername(username);
          // You could add additional logic specific to room joining here
        }
      });
    } catch (error) {
      console.error('Join room error:', error);
    }
  };

  // Create consumer for a producer
  const createConsumer = async (producerId, userId, username, mediaType, enabled) => {
    try {
      setError('');
      // 1. Request server to create consumer
      console.log('emit createConsumer', producerId, userId);
      socketRef.current.emit('createConsumer', {
        producerId,
        rtpCapabilities: deviceRef.current.rtpCapabilities // Crucial: send device capabilities
      }, async (response) => {
        if (response.error) {
          setError(response.message); // Set error from server response
          return; //new Error(response.message);
        }

        if (mediaType === 'audio') {
          // Enable audio jitter buffer (for low-latency audio)
          response.rtpParameters.codecs[0].parameters.apt = 100;
        }

        let consumerOptions = {
          id: response.id,
          producerId: response.producerId,
          kind: response.kind,
          rtpParameters: response.rtpParameters
        };

        if (mediaType === 'audio') {
          // Enable audio jitter buffer (for low-latency audio)
          // consumerOptions.rtpParameters.codecs[0].parameters.apt = 100;
          consumerOptions = {
            ...consumerOptions,
            jitterBuffer: {
              target: 20 // Aggressive jitter buffer (ms)
            }
          }
        }

        // 2. Create consumer from server parameters
        const consumer = await consumerTransportRef.current.consume(consumerOptions);

        // 3. Add track to stream manager and create/update stream
        const trackMediaType = response.kind; // 'audio' or 'video'
        streamManagerRef.current.addTrack(response.userId, consumer.track);
        streamManagerRef.current.setTrackEnabled(response.userId, trackMediaType, enabled);
        
        // Get the updated stream for this user
        const stream = streamManagerRef.current.getStream(response.userId);
        
        // Add/update participant with the new stream
        if (stream) {
          // Check if this producer was disabled
          const mediaType = response.kind; // 'audio' or 'video'
          const mediaStates = {};
          if (mediaType === 'video') mediaStates.isCameraEnabled = enabled;
          if (mediaType === 'audio') mediaStates.isMicrophoneEnabled = enabled;

          addParticipant(response.userId, username, stream, false, mediaStates);
        }

        // 4. Handle track ending
        consumer.track.onended = () => {
          streamManagerRef.current.removeTrack(response.userId, trackMediaType);
          
          // Check if the user still has any tracks
          const updatedStream = streamManagerRef.current.getStream(response.userId);
          if (!updatedStream || updatedStream.getTracks().length === 0) {
            removeParticipant(response.userId);
          } else {
            // Update the participant with the new stream state
            addParticipant(response.userId, username, updatedStream);
          }
        };

        // 5. Notify server we're ready to receive
        socketRef.current.emit('resumeConsumer', { consumerId: consumer.id });
      });
    } catch (error) {
      console.error('Consumer creation failed:', error);
    }
  };

  return (
    <div className="app-container">
      {!isConnected ? (
        <JoinForm 
          onJoin={handleJoinRoom}
          onCreate={handleCreateRoom}
          error={error}
          setError={setError}
        />
      ) : (
        <VideoRoom 
          participants={participants} 
          roomId={currentRoomId}
          username={currentUsername}
          handleLeaveRoom={handleLeaveRoom}
          socketRef={socketRef}
          streamManagerRef={streamManagerRef}
        />
      )}
    </div>
  );
};

export default App;