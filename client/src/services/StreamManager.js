// StreamManager.js
export default class StreamManager {
  constructor() {
    this.participants = new Map(); // UserId -> { audioTrack, videoTrack, stream }
  }

  addTrack(userId, track) {
    // Get or create participant data
    if (!this.participants.has(userId)) {
      this.participants.set(userId, {
        audioTrack: null,
        videoTrack: null,
        stream: new MediaStream()
      });
    }
    const participant = this.participants.get(userId);
   
    // Store track based on kind and add to stream
    if (track.kind === 'audio') {
      // Remove old audio track if exists
      if (participant.audioTrack) {
        participant.stream.removeTrack(participant.audioTrack);
      }
      participant.audioTrack = track;
    } else if (track.kind === 'video') {
      // Remove old video track if exists
      if (participant.videoTrack) {
        participant.stream.removeTrack(participant.videoTrack);
      }
      participant.videoTrack = track;
    }
   
    // Add new track to stream
    participant.stream.addTrack(track);
   
    return participant.stream;
  }

  removeTrack(userId, kind) {
    if (!this.participants.has(userId)) return null;
   
    const participant = this.participants.get(userId);
   
    if (kind === 'audio' && participant.audioTrack) {
      participant.stream.removeTrack(participant.audioTrack);
      participant.audioTrack = null;
    } else if (kind === 'video' && participant.videoTrack) {
      participant.stream.removeTrack(participant.videoTrack);
      participant.videoTrack = null;
    }
   
    // If no tracks left, remove participant
    if (!participant.audioTrack && !participant.videoTrack) {
      this.participants.delete(userId);
      return null;
    }
   
    return participant.stream;
  }

  removeAllTracks() {
    this.participants.forEach((participant) => {
      participant.stream.getTracks().forEach(track => track.stop());
      participant.stream = new MediaStream();
    });
  }

  getStream(userId) {
    if (!this.participants.has(userId)) return null;
    return this.participants.get(userId).stream;
  }

  hasParticipant(userId) {
    return this.participants.has(userId);
  }

  getAllParticipants() {
    return Array.from(this.participants.keys());
  }

  // New methods for camera and audio control
  setTrackEnabled(userId, kind, enabled) {
    if (!this.participants.has(userId)) return false;
    
    const participant = this.participants.get(userId);
    
    if (kind === 'video' && participant.videoTrack) {
      participant.videoTrack.enabled = enabled;
      return true;
    } else if (kind === 'audio' && participant.audioTrack) {
      participant.audioTrack.enabled = enabled;
      return true;
    }
    
    return false;
  }

  toggleCamera(userId) {
    if (!this.participants.has(userId)) return false;
    
    const participant = this.participants.get(userId);
    if (!participant.videoTrack) return false;
    
    participant.videoTrack.enabled = !participant.videoTrack.enabled;
    return participant.videoTrack.enabled;
  }

  toggleAudio(userId) {
    if (!this.participants.has(userId)) return false;
    
    const participant = this.participants.get(userId);
    if (!participant.audioTrack) return false;
    
    participant.audioTrack.enabled = !participant.audioTrack.enabled;
    return participant.audioTrack.enabled;
  }

  enableCamera(userId, enable = true) {
    if (!this.participants.has(userId)) return false;
    
    const participant = this.participants.get(userId);
    if (!participant.videoTrack) return false;
    
    participant.videoTrack.enabled = enable;
    return participant.videoTrack.enabled;
  }

  enableAudio(userId, enable = true) {
    if (!this.participants.has(userId)) return false;
    
    const participant = this.participants.get(userId);
    if (!participant.audioTrack) return false;
    
    participant.audioTrack.enabled = enable;
    return participant.audioTrack.enabled;
  }

  isCameraEnabled(userId) {
    if (!this.participants.has(userId)) return false;
    
    const participant = this.participants.get(userId);
    if (!participant.videoTrack) return false;
    
    return participant.videoTrack.enabled;
  }

  isAudioEnabled(userId) {
    if (!this.participants.has(userId)) return false;
    
    const participant = this.participants.get(userId);
    if (!participant.audioTrack) return false;
    
    return participant.audioTrack.enabled;
  }
}