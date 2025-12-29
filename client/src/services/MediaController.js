// MediaController.js
export default class MediaController {
  constructor(socket, streamManager, roomId) {
    this.socket = socket;
    this.streamManager = streamManager;
    this.roomId = roomId;
  }
  
  // Methods to request media state changes
  toggleCamera(userId) {
    // Get current state to determine new state
    const currentState = this.streamManager.isCameraEnabled(userId);
    const newState = !currentState;
    
    // Request state change via socket
    this.socket.emit('mediaStateChange', {
      userId,
      kind: 'video',
      enabled: newState,
      roomId: this.roomId
    });
    
    return newState; // Return expected new state
  }
  
  toggleAudio(userId) {
    // Get current state to determine new state
    const currentState = this.streamManager.isAudioEnabled(userId);
    const newState = !currentState;
    
    // Request state change via socket
    this.socket.emit('mediaStateChange', {
      userId,
      kind: 'audio',
      enabled: newState,
      roomId: this.roomId
    });
    
    return newState; // Return expected new state
  }
  
  enableCamera(userId, enable = true) {
    // Request state change via socket
    this.socket.emit('mediaStateChange', {
      userId,
      kind: 'video',
      enabled: enable,
      roomId: this.roomId
    });
    
    return enable; // Return expected new state
  }
  
  enableAudio(userId, enable = true) {
    // Request state change via socket
    this.socket.emit('mediaStateChange', {
      userId,
      kind: 'audio',
      enabled: enable,
      roomId: this.roomId
    });
    
    return enable; // Return expected new state
  }
  
  // Process a media state change event
  handleMediaStateChange(data) {
    const { userId, kind, enabled } = data;
    return this.streamManager.setTrackEnabled(userId, kind, enabled);
  }
}
