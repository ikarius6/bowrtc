// src/components/JoinForm.jsx
import React, { useState } from 'react';

const JoinForm = ({ onJoin, onCreate, error, setError }) => {
  const [username, setUsername] = useState('');
  const [roomId, setRoomId] = useState('');
  const [isCreateMode, setIsCreateMode] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    
    if (!username) {
      setError('Please enter a username');
      return;
    }
    
    if (!isCreateMode && !roomId) {
      setError('Please enter a room ID');
      return;
    }
    
    try {
      if (isCreateMode) {
        onCreate({ username });
      } else {
        onJoin({ username, roomId });
      }
    } catch (error) {
      setError(error.message || 'An error occurred');
    }
  };

  // When switching modes, clear any previous errors
  const handleModeChange = (createMode) => {
    if (setError) setError('');
    setIsCreateMode(createMode);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-md mx-auto mt-20 p-8 bg-white rounded-lg shadow-xl"
    >
      <div className="mb-6 flex justify-center">
        <div className="inline-flex rounded-md shadow-sm" role="group">
          <button
            type="button"
            className={`px-4 py-2 text-sm font-medium rounded-l-lg ${
              !isCreateMode
                ? 'bg-blue-700 text-white'
                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
            }`}
            onClick={() => handleModeChange(false)}
          >
            Join Room
          </button>
          <button
            type="button"
            className={`px-4 py-2 text-sm font-medium rounded-r-lg ${
              isCreateMode
                ? 'bg-blue-700 text-white'
                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
            }`}
            onClick={() => handleModeChange(true)}
          >
            Create Room
          </button>
        </div>
      </div>
      
      <div className="mb-6">
        <label htmlFor="username" className="block mb-2 text-sm font-medium text-gray-900">
          Username
        </label>
        <input
          type="text"
          id="username"
          className="bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block w-full p-2.5"
          placeholder="Enter your username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
        />
      </div>
      
      {!isCreateMode && (
        <div className="mb-6">
          <label htmlFor="roomId" className="block mb-2 text-sm font-medium text-gray-900">
            Room ID
          </label>
          <input
            type="text"
            id="roomId"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            className="bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block w-full p-2.5"
            placeholder="Enter room ID"
            required
          />
        </div>
      )}
      
      {error && (
        <div className="mb-6 p-4 text-sm text-red-700 bg-red-100 rounded-lg" role="alert">
          <span className="font-medium">Error:</span> {error}
        </div>
      )}
      
      <button
        type="submit"
        className="w-full text-white bg-blue-700 hover:bg-blue-800 focus:ring-4 focus:outline-none focus:ring-blue-300 font-medium rounded-lg text-sm px-5 py-2.5 text-center transition-colors"
      >
        {isCreateMode ? 'Create Room' : 'Join Room'}
      </button>
    </form>
  );
}

export default JoinForm;