// A local stand-in for the public PeerJS meeting-point server, for testing
// online play on one computer: npm run peerserver, then open the game twice
// with ?peerserver=127.0.0.1:9000 on the end of the address.
require('peer').PeerServer({ port: 9000, host: '127.0.0.1', path: '/' }, () => console.log('PeerJS test server on 127.0.0.1:9000'));
