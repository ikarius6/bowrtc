BowRTC by Mr.Jack
======

BowRTC is a web application that allows users to create and join video conferences using WebRTC and Mediasoup. It is built using Node.js and Astro/React.

## Features
- User authentication and authorization
- Room creation and management
- Producer and consumer management
- Chat functionality
- Mediasoup integration for media streaming
- Docker support

## Getting Started
To get started, follow these steps:

1. Clone the repository:
   ```bash
   git clone https://github.com/ikarius6/bowrtc.git
   ```

2. Navigate to the project directory:
   ```bash
   cd bowrtc
   ```

3. Prepare the server
   ```bash
   cd server
   npm install
   ```

4. Run the server:
   ```bash
   npm run dev
   ```

5. Prepare the client
   ```bash
   cd ../client
   npm install
   ```

6. Run the client:
   ```bash
   npm run dev
   ```

6. Open http://localhost:4321 in your browser to access the application.

## Docker
To run the application using Docker, follow these steps:

1. Build and start the Docker images:
   ```bash
   docker-compose up --build
   ```

2. Open http://localhost:4321 in your browser to access the application.

## License
This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for more information.
