import { io } from 'socket.io-client';

async function test() {
  console.log('Connecting to server on 3001...');
  const socketHost = io('http://localhost:3001');
  const socketCtrl = io('http://localhost:3001');

  await new Promise((r) => socketHost.on('connect', r));
  await new Promise((r) => socketCtrl.on('connect', r));
  console.log('Both sockets connected. Host:', socketHost.id, 'Ctrl:', socketCtrl.id);

  // 1. Host creates room
  const hostRes = await new Promise((resolve) => {
    socketHost.emit('room:create', {}, resolve);
  });
  console.log('Host created room:', hostRes);

  // 2. Controller listens for game:changed
  let receivedGameChanged = null;
  socketCtrl.on('game:changed', (data) => {
    console.log('Controller received game:changed:', data);
    receivedGameChanged = data.gameId;
  });

  // Controller joins room
  const joinRes = await new Promise((resolve) => {
    socketCtrl.emit('room:join', { roomCode: hostRes.roomCode, name: 'Phone1' }, resolve);
  });
  console.log('Controller join result:', joinRes);

  // 3. Host sets game to pong with callback
  const setGameRes = await new Promise((resolve) => {
    socketHost.emit('room:set_game', { gameId: 'pong' }, (res) => {
      resolve(res);
    });
    // Fallback timer if no callback implemented
    setTimeout(() => resolve('timeout_no_callback'), 1000);
  });
  console.log('set_game response:', setGameRes);

  // Wait a bit
  await new Promise((r) => setTimeout(r, 500));
  console.log('Final receivedGameChanged on controller:', receivedGameChanged);

  // 4. Test controller 2 join
  const socketCtrl2 = io('http://localhost:3001');
  await new Promise((r) => socketCtrl2.on('connect', r));
  const joinRes2 = await new Promise((resolve) => {
    socketCtrl2.emit('room:join', { roomCode: hostRes.roomCode, name: 'Phone2' }, resolve);
  });
  console.log('Controller 2 join result:', joinRes2.activeGame);

  socketHost.disconnect();
  socketCtrl.disconnect();
  socketCtrl2.disconnect();
}

test().catch(console.error);
