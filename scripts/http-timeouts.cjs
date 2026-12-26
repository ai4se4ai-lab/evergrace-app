/**
 * Loaded before the server starts. Node drops any request still arriving after
 * five minutes, which cuts off large video uploads on slow connections. Next.js
 * has no setting for it. The separate one-minute limit on headers stays.
 */
const http = require("node:http");

const createServer = http.createServer;
http.createServer = (...args) => {
  const server = createServer(...args);
  server.requestTimeout = 2 * 60 * 60 * 1000;
  return server;
};
