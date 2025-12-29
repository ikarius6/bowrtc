import React, { useState, useEffect, useRef } from 'react';
import { ChatBubbleLeftRightIcon, XMarkIcon, PaperAirplaneIcon } from '@heroicons/react/24/outline';

const Chat = ({ socketRef, username, roomId }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState([]);
  const messagesEndRef = useRef(null);

  // Handle receiving messages
  useEffect(() => {
    if (!socketRef.current) return;

    const handleChatMessage = (data) => {
      setMessages((prevMessages) => [...prevMessages, data]);
    };

    socketRef.current.on('chatMessage', handleChatMessage);

    return () => {
      socketRef.current.off('chatMessage', handleChatMessage);
    };
  }, [socketRef]);

  // Auto scroll to bottom when new messages arrive
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const handleSendMessage = (e) => {
    e.preventDefault();
    
    if (!message.trim() || !socketRef.current) return;
    
    const messageData = {
      userId: socketRef.current.id,
      username,
      text: message.trim(),
      timestamp: new Date().toISOString()
    };
    
    socketRef.current.emit('sendChatMessage', { roomId, ...messageData });
    
    // Add own message to local state (optimistic UI update)
    setMessages((prevMessages) => [...prevMessages, { ...messageData, isOwnMessage: true }]);
    setMessage('');
  };

  return (
    <div className="fixed bottom-0 right-0 mb-4 mr-4 z-50 flex flex-col items-end">
      {/* Chat toggle button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-center w-12 h-12 rounded-full bg-blue-600 text-white shadow-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
        aria-label={isOpen ? "Close chat" : "Open chat"}
      >
        {isOpen ? (
          <XMarkIcon className="h-6 w-6" />
        ) : (
          <ChatBubbleLeftRightIcon className="h-6 w-6" />
        )}
      </button>
      
      {/* Chat panel */}
      {isOpen && (
        <div className="mt-2 w-80 sm:w-96 bg-white rounded-lg shadow-xl flex flex-col overflow-hidden transition-all duration-300 ease-in-out" style={{ height: "400px" }}>
          {/* Header */}
          <div className="px-4 py-3 bg-blue-600 text-white flex justify-between items-center">
            <h3 className="text-lg font-medium">Room Chat</h3>
            <button 
              onClick={() => setIsOpen(false)}
              className="text-white hover:text-gray-200 focus:outline-none"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
          
          {/* Messages */}
          <div className="flex-1 p-4 overflow-y-auto">
            {messages.length === 0 ? (
              <p className="text-gray-500 text-center">No messages yet</p>
            ) : (
              messages.map((msg, index) => (
                <div
                  key={index}
                  className={`mb-3 ${msg.isOwnMessage || msg.userId === socketRef.current.id ? 'ml-auto' : 'mr-auto'}`}
                >
                  <div
                    className={`max-w-xs rounded-lg px-4 py-2 ${
                      msg.isOwnMessage || msg.userId === socketRef.current.id
                        ? 'bg-blue-600 text-white rounded-br-none'
                        : 'bg-gray-200 text-gray-900 rounded-bl-none'
                    }`}
                  >
                    {!msg.isOwnMessage && msg.userId !== socketRef.current.id && (
                      <p className="text-xs font-bold mb-1">{msg.username}</p>
                    )}
                    <p>{msg.text}</p>
                    <p className="text-xs mt-1 opacity-75">
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>
          
          {/* Input */}
          <form onSubmit={handleSendMessage} className="border-t border-gray-200 p-2 flex">
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type a message..."
              className="flex-1 px-3 py-2 rounded-l-lg focus:outline-none focus:ring-2 focus:ring-blue-500 border border-gray-300"
            />
            <button
              type="submit"
              className="bg-blue-600 text-white px-4 py-2 rounded-r-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={!message.trim()}
            >
              <PaperAirplaneIcon className="h-5 w-5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

export default Chat;