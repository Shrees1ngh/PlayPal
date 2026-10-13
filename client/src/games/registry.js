import ReactionGame from './ReactionGame';
import TankArenaGame from './TankArenaGame';
import DrawGame from './DrawGame';
import PlaygroundGame from './PlaygroundGame';
import QuizGame from './QuizGame';

export const GAMES = [
  {
    id: 'quiz',
    title: 'Quiz Clash',
    badge: 'TRIVIA PARTY',
    icon: '🧠',
    minPlayers: 1,
    maxPlayers: 6,
    color: '#FF3366',
    borderColor: 'rgba(255, 51, 102, 0.4)',
    buttonClass: 'arcade-btn',
    buttonStyle: {
      background: 'linear-gradient(135deg, #FF3366, #990033)',
      color: '#fff',
      boxShadow: '0 6px 20px rgba(255, 51, 102, 0.4)',
    },
    description: 'Fast-paced party trivia! Questions appear on laptop screen; players smash colored shapes on their phones to lock in answers!',
    HostComponent: QuizGame,
  },
  {
    id: 'draw',
    title: 'Draw & Guess',
    badge: 'PARTY PICTIONARY',
    icon: '🎨',
    minPlayers: 2,
    maxPlayers: 6,
    color: 'var(--neon-yellow)',
    borderColor: 'rgba(255, 230, 0, 0.4)',
    buttonClass: 'arcade-btn',
    buttonStyle: {
      background: 'linear-gradient(135deg, #FFE600, #FF9900)',
      color: '#030816',
      boxShadow: '0 6px 20px rgba(255, 230, 0, 0.4)',
    },
    description: 'One player draws secretly on their smartphone canvas while others race to guess the word in live chat!',
    HostComponent: DrawGame,
  },
  {
    id: 'tank',
    title: 'Neon Tank Arena',
    badge: '2D COMBAT ARENA',
    icon: '🎯',
    minPlayers: 2,
    maxPlayers: 4,
    color: 'var(--neon-green)',
    borderColor: 'rgba(0, 255, 136, 0.35)',
    buttonClass: 'arcade-btn',
    buttonStyle: {
      background: 'linear-gradient(135deg, #00FF88, #00B359)',
      color: '#030816',
      boxShadow: '0 6px 20px rgba(0, 255, 136, 0.35)',
    },
    description: '360° top-down tank warfare! Drive with phone joystick, fire bouncing cannon shells, loot shields, and blast friends.',
    HostComponent: TankArenaGame,
  },
  {
    id: 'reaction',
    title: 'Reaction Blitz',
    badge: 'LIGHTNING DUEL',
    icon: '⚡',
    minPlayers: 2,
    maxPlayers: 6,
    color: 'var(--neon-pink)',
    borderColor: 'rgba(255, 0, 127, 0.35)',
    buttonClass: 'arcade-btn arcade-btn-pink',
    buttonStyle: {},
    description: 'High-stakes tap battle! Wait for the neon green flash and smash your controller. Features false start penalties and podium scores.',
    HostComponent: ReactionGame,
  },
  {
    id: 'playground',
    title: 'Controls Playground',
    badge: 'LATENCY SANDBOX',
    icon: '🕹️',
    minPlayers: 1,
    maxPlayers: 6,
    color: 'var(--neon-cyan)',
    borderColor: 'rgba(0, 240, 255, 0.3)',
    buttonClass: 'arcade-btn',
    buttonStyle: {},
    description: 'Test virtual analog joystick movement, button taps, particle pulses, and measure live real-time latency with phones.',
    HostComponent: PlaygroundGame,
  },
];

export const getGameById = (id) => GAMES.find((g) => g.id === id);

