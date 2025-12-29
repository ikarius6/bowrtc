import React, { useRef, useEffect, useState } from 'react';
import Video from './Video';
import RoomId from './RoomId';
import Chat from './Chat';
import MediaController from '../services/MediaController';
import { VideoCameraIcon, VideoCameraSlashIcon, SpeakerWaveIcon, SpeakerXMarkIcon } from '@heroicons/react/24/outline';

const VideoRoom = ({ participants, roomId, username, handleLeaveRoom, socketRef, streamManagerRef }) => {
  const [localParticipants, setLocalParticipants] = useState(participants);
  const [isCameraEnabled, setIsCameraEnabled] = useState(true);
  const [isMicrophoneEnabled, setIsMicrophoneEnabled] = useState(true);

  const mediaControllerRef = useRef(null);

  // Sync local state when prop changes
  useEffect(() => {
    setLocalParticipants(participants);
  }, [participants]);

  useEffect(() => {
    // Create media controller
    mediaControllerRef.current = new MediaController(socketRef.current, streamManagerRef.current, roomId);

    // Handle media state changes
    socketRef.current.on('mediaStateChange', (data) => {
      const { userId, kind, enabled } = data;

      // Handle change
      const success = mediaControllerRef.current.handleMediaStateChange(data);

      // Update UI if change was successful
      if (success) {
        if (kind === 'video') {
          setLocalParticipants(prev =>
            prev.map(participant =>
              participant.userId === userId
                ? { ...participant, isCameraEnabled: enabled }
                : participant
            )
          );
          // updateCameraIcon(userId, enabled);
        } else if (kind === 'audio') {
          setLocalParticipants(prev =>
            prev.map(participant =>
              participant.userId === userId
                ? { ...participant, isMicrophoneEnabled: enabled }
                : participant
            )
          );
        }
      }
    });

    return () => {
      // Cleanup on component unmount
      socketRef.current.off('mediaStateChange');
    };
  }, []);

  const handleToogleVideo = (userId) => {
    setIsCameraEnabled(mediaControllerRef.current.toggleCamera(userId));
  }

  const handleToggleAudio = (userId) => {
    setIsMicrophoneEnabled(mediaControllerRef.current.toggleAudio(userId));
  };

  return (
    <div className="p-8 min-h-screen bg-gray-100 items-center justify-center">
      <div className="w-full p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        <RoomId roomId={roomId} />
        <div className="text-gray-600 text-sm bg-gray-200 font-medium rounded-full text-sm px-5 py-2.5 text-center">
          {participants.length} participant{participants.length !== 1 ? 's' : ''}
        </div>
        <button
          onClick={handleLeaveRoom}
          className="bg-red-500 hover:bg-red-700 focus:ring-4 focus:outline-none focus:ring-red-300 font-medium rounded-lg text-sm px-5 py-2.5 text-center transition-colors"
        >
          Leave Room
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {localParticipants.map((participant) => (
          <div
            key={participant.userId}
            className="relative rounded-lg overflow-hidden aspect-video"
          >
            {/* Video element always rendered for audio, invisible when camera is off */}
            <Video
              className={`w-full h-full object-cover ${!participant.isCameraEnabled ? 'invisible' : ''}`}
              autoPlay
              playsInline
              id={`video-${participant.userId}`}
              muted={participant.isLocal}
              srcObject={participant.stream}
            ></Video>

            {/* Avatar shown when camera is off */}
            {!participant.isCameraEnabled && (
              <div className="absolute inset-0 flex items-center justify-center bg-gray-200">
                <img
                  src={`https://ui-avatars.com/api/?name=${participant.username}&background=random&size=512`}
                  alt="avatar"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="absolute bottom-2 left-2 bg-black bg-opacity-50 text-white px-3 py-1 rounded-lg text-sm font-semibold">
              {participant.isLocal ? 'You' : participant.username}
            </div>
            {/* Local user controls */}
            {participant.isLocal && (
              <div className="absolute bottom-2 right-2 flex gap-2 bg-black bg-opacity-50 text-white px-3 py-1 rounded-lg text-sm font-semibold">
                <button
                  onClick={() => handleToogleVideo(participant.userId)}
                  className="bg-red-500 hover:bg-red-700 focus:ring-4 focus:outline-none focus:ring-red-300 font-medium rounded-lg text-sm px-3 py-2 text-center transition-colors"
                >
                  {isCameraEnabled ? (
                    <VideoCameraIcon className="h-5 w-5" />
                  ) : (
                    <VideoCameraSlashIcon className="h-5 w-5" />
                  )}
                </button>
                <button
                  onClick={() => handleToggleAudio(participant.userId)}
                  className="bg-blue-500 hover:bg-blue-700 focus:ring-4 focus:outline-none focus:ring-blue-300 font-medium rounded-lg text-sm px-3 py-2 text-center transition-colors"
                >
                  {isMicrophoneEnabled ? (
                    <SpeakerWaveIcon className="h-5 w-5" />
                  ) : (
                    <SpeakerXMarkIcon className="h-5 w-5" />
                  )}
                </button>
              </div>
            )}

            {/* Remote user indicators */}
            {!participant.isLocal && (
              <div className="absolute bottom-2 right-2 flex gap-2 bg-black bg-opacity-50 text-white px-3 py-1 rounded-lg text-sm font-semibold">
                {participant.isCameraEnabled ? (
                  <VideoCameraIcon className="h-5 w-5" />
                ) : (
                  <VideoCameraSlashIcon className="h-5 w-5" />
                )}
                {participant.isMicrophoneEnabled ? (
                  <SpeakerWaveIcon className="h-5 w-5" />
                ) : (
                  <SpeakerXMarkIcon className="h-5 w-5" />
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      <Chat
        socketRef={socketRef}
        username={username}
        roomId={roomId}
      />
    </div>
  );
};

export default VideoRoom;