// Optional settings for your own deployment. Everything works without changes.
window.VP_CONFIG = {
  // Add TURN servers here if some players can't connect (strict office or
  // mobile networks). Example with a free Metered.ca or Cloudflare TURN key:
  // iceServers: [{ urls: 'turn:YOUR_TURN_HOST:3478', username: 'USER', credential: 'PASS' }],
  iceServers: [],

  // To use your own PeerJS signalling server instead of the free public one:
  // peerServer: { host: 'your-peer-server.example.com', port: 443, path: '/', secure: true },
  peerServer: null,
};
