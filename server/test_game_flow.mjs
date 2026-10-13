import { io } from 'socket.io-client';

const socketHost = io('http://localhost:3001');
const socketCtrl = io('http://localhost:3001');

async function test() {
  console.log('Testing game:changed event flow...');

  // 1. Host creates room
  const hostRes = await new Promise((resolve) => {
    socketHost.emit('room:create', {}, resolve);
  });
  console.log('Host created room:', hostRes.roomCode);

  // 2. Controller joins room
  let receivedGameChanged = null;
  socketCtrl.on('game:changed', (data) => {
    console.log('Controller received game:changed:', data);
    receivedGameChanged = data.gameId;
  });

  const joinRes = await new Promise((resolve) => {
    socketCtrl.emit('room:join', { roomCode: hostRes.roomCode, name: 'Phone1' }, resolve);
  });
  console.log('Controller joined room:', joinRes.success, 'activeGame:', joinRes.activeGame);

  // 3. Host sets game to pong
  socketHost.emit('room:set_game', { gameId: 'pong' });

  // Wait 1 second
  await new Promise((r) => setTimeout(r, 1000));

  console.log('Result receivedGameChanged:', receivedGameChanged);

  // 4. Now test what happens if a NEW controller joins AFTER game is set to pong:
  const socketCtrl2 = io('http://localhost:3001');
  const joinRes2 = await new Promise((resolve) => {
    socketCtrl2.emit('room:join', { roomCode: hostRes.roomCode, name: 'Phone2' }, resolve);
  });
  console.log('Controller 2 joined after game started. activeGame:', joinRes2.activeGame);

  socketHost.disconnect();
  socketCtrl.disconnect();
  socketCtrl2.disconnect();
}

test().catch(console.error);
