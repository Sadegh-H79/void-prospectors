// Optional settings for your own deployment. Everything works without changes.
window.VP_CONFIG = {
  // Add TURN servers here if some players can't connect (strict office or
  // mobile networks). Example with a free Metered.ca or Cloudflare TURN key:
  // iceServers: [{ urls: 'turn:YOUR_TURN_HOST:3478', username: 'USER', credential: 'PASS' }],
  // Free ExpressTURN relay, used only when a direct connection fails.
  iceServers: [
    { urls: ['turn:free.expressturn.com:3478', 'turn:free.expressturn.com:3478?transport=tcp'], username: '000000002113282624', credential: 'hfdOrvKc37LWfhcBGhRIo7Ldl0E=' },
  ],

  // Or a link that returns a list of relay servers, such as the one Metered's
  // free plan gives you (see DEPLOY.md):
  // iceServersUrl: 'https://YOUR-APP.metered.live/api/v1/turn/credentials?apiKey=YOUR_KEY',
  iceServersUrl: '',

  // To use your own PeerJS signalling server instead of the free public one:
  // peerServer: { host: 'your-peer-server.example.com', port: 443, path: '/', secure: true },
  peerServer: null,
};
