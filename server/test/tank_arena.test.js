import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

describe('Tank Arena Lifecycle & Survivor Resolution', () => {
  function createTankEngine(players) {
    const tanks = {};
    const inputs = {};

    players.forEach((p, idx) => {
      tanks[p.id] = {
        id: p.id,
        name: p.name,
        alive: true,
        connected: p.connected !== false,
        hp: 100,
      };
      inputs[p.id] = { x: 0, y: 0, shoot: false, boost: false };
    });

    return {
      tanks,
      inputs,
      roundActive: true,
    };
  }

  function syncPlayerRoster(engine, updatedPlayers) {
    const activePlayerIds = new Set(updatedPlayers.map((p) => p.id));

    // Prune tanks for players permanently removed / kicked from room
    Object.keys(engine.tanks).forEach((id) => {
      if (!activePlayerIds.has(id)) {
        delete engine.tanks[id];
        delete engine.inputs[id];
      }
    });

    // Update connection status and clear inputs for disconnected players
    updatedPlayers.forEach((p) => {
      if (engine.tanks[p.id]) {
        const wasConnected = engine.tanks[p.id].connected;
        engine.tanks[p.id].connected = p.connected !== false;

        // Immediately zero out held controls if player dropped connection
        if (wasConnected && p.connected === false && engine.inputs[p.id]) {
          engine.inputs[p.id] = { x: 0, y: 0, shoot: false, boost: false };
        }
      }
    });
  }

  function evaluateRoundState(engine) {
    const remainingAlive = Object.values(engine.tanks).filter((t) => t.alive && t.connected);
    const totalTanks = Object.values(engine.tanks).length;

    if (totalTanks >= 2 && remainingAlive.length <= 1 && engine.roundActive) {
      engine.roundActive = false;
      const winner = remainingAlive[0] || null;
      return { ended: true, winner };
    }

    return { ended: false, winner: null };
  }

  test('REGRESSION: Prunes ghost tanks when players are permanently kicked', () => {
    const players = [
      { id: 'tank-1', name: 'Tank Alpha', connected: true },
      { id: 'tank-2', name: 'Tank Bravo', connected: true },
    ];
    const engine = createTankEngine(players);
    assert.equal(Object.keys(engine.tanks).length, 2);

    // Host kicks Tank Bravo (removed from players roster)
    syncPlayerRoster(engine, [{ id: 'tank-1', name: 'Tank Alpha', connected: true }]);

    assert.equal(engine.tanks['tank-2'], undefined, 'Kicked tank should be pruned');
    assert.equal(engine.inputs['tank-2'], undefined, 'Kicked tank inputs should be cleared');
  });

  test('REGRESSION: Clears held inputs immediately when player disconnects', () => {
    const players = [
      { id: 'tank-1', name: 'Tank Alpha', connected: true },
      { id: 'tank-2', name: 'Tank Bravo', connected: true },
    ];
    const engine = createTankEngine(players);

    // Tank 2 was holding joystick and boost
    engine.inputs['tank-2'] = { x: 1.0, y: -0.5, shoot: false, boost: true };

    // Tank 2 temporarily disconnects
    syncPlayerRoster(engine, [
      { id: 'tank-1', name: 'Tank Alpha', connected: true },
      { id: 'tank-2', name: 'Tank Bravo', connected: false },
    ]);

    assert.equal(engine.tanks['tank-2'].connected, false);
    assert.deepEqual(engine.inputs['tank-2'], { x: 0, y: 0, shoot: false, boost: false }, 'Inputs must be reset to neutral');
  });

  test('REGRESSION: Resolves round correctly when opponent disconnects (prevents deadlock)', () => {
    const players = [
      { id: 'tank-1', name: 'Tank Alpha', connected: true },
      { id: 'tank-2', name: 'Tank Bravo', connected: true },
    ];
    const engine = createTankEngine(players);

    // Both tanks alive, round active
    let res = evaluateRoundState(engine);
    assert.equal(res.ended, false);

    // Tank 2 disconnects or is destroyed
    engine.tanks['tank-2'].connected = false;

    // Must resolve with Tank 1 as winner
    res = evaluateRoundState(engine);
    assert.equal(res.ended, true);
    assert.equal(res.winner.id, 'tank-1');
  });

  test('REGRESSION: Preserves simulation state when player roster updates', () => {
    const players = [
      { id: 'tank-1', name: 'Tank Alpha', connected: true },
      { id: 'tank-2', name: 'Tank Bravo', connected: true },
    ];
    const engine = createTankEngine(players);

    // Damage tank 1
    engine.tanks['tank-1'].hp = 32;

    // Roster update (e.g., player profile or non-combat player joined)
    syncPlayerRoster(engine, [
      { id: 'tank-1', name: 'Tank Alpha (Renamed)', connected: true },
      { id: 'tank-2', name: 'Tank Bravo', connected: true },
    ]);

    assert.equal(engine.tanks['tank-1'].hp, 32, 'HP should not reset to 100 on roster sync');
    assert.equal(engine.roundActive, true);
  });
});
