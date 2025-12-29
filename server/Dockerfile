FROM node:23

RUN apt-get update && apt-get install -y build-essential python3

WORKDIR /app

# Copy package files and install dependencies
COPY package*.json ./
RUN npm i

# Copy source code
COPY . .

# Expose main server port
EXPOSE 3000
# Expose media ports range for MediaSoup
EXPOSE 10000-10100

CMD ["npm", "start"]
