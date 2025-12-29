FROM node:23
WORKDIR /app
COPY . .
RUN npm i
EXPOSE 4321

CMD ["npm", "run", "dev", "--", "--host"]