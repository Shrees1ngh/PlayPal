import TankArenaGame from './TankArenaGame';
import DrawGame from './DrawGame';
import QuizGame from './QuizGame';
import PongGame from './PongGame';
import NitroGame from './nitro/NitroGame';

import TankController from '../components/controllers/TankController';
import DrawController from '../components/controllers/DrawController';
import QuizController from '../components/controllers/QuizController';
import PongController from '../components/controllers/PongController';
import NitroController from '../components/controllers/NitroController';

export const GAMES = [
  {
    id: 'pong',
    title: 'Pong Arena',
    badge: 'RETRO ARCADE DUEL',
    icon: '🏓',
    minPlayers: 2,
    maxPlayers: 2,
    color: '#00F0FF',
    borderColor: 'rgba(0, 240, 255, 0.4)',
    buttonClass: 'arcade-btn',
    buttonStyle: {
      background: 'linear-gradient(135deg, #00F0FF, #0077FF)',
      color: '#030816',
      boxShadow: '0 6px 20px rgba(0, 240, 255, 0.4)',
    },
    description: 'High-speed two-player cyber tennis! Slide phone paddle vertically to return accelerating rallies. First to 5 points takes the crown.',
    instructions: [
      'Each player controls one vertical paddle on their phone.',
      'Touch and drag on the controller slider or use ▲/▼ buttons.',
      'Hit the ball with the paddle edge to create steep reflection angles.',
      'Ball speed accelerates with each rally return!',
      'Keyboard fallback: W/S for Left Paddle, ↑/↓ for Right Paddle.',
    ],
    HostComponent: PongGame,
    ControllerComponent: PongController,
    inputEvents: ['PADDLE_MOVE', 'JOYSTICK', 'BTN_DOWN', 'BTN_UP'],
    lifecycle: {
      init: () => {},
      cleanup: () => {},
    },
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
    instructions: [
      'Steer and aim your tank using the 360° analog joystick on your phone.',
      'Tap FIRE (A) to shoot cannon shells that ricochet off walls.',
      'Hold NITRO (B) for a temporary speed surge.',
      'Grab glowing power-ups: Shield (🛡️), Nitro (⚡), Triple Shot (💥), Health (❤️).',
    ],
    HostComponent: TankArenaGame,
    ControllerComponent: TankController,
    inputEvents: ['JOYSTICK', 'BTN_DOWN', 'BTN_UP'],
    lifecycle: {
      init: () => {},
      cleanup: () => {},
    },
  },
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
    instructions: [
      'Questions and 15s timer appear on the laptop/TV screen.',
      'Your phone displays 4 colored shape buttons (Red ▲, Cyan ◆, Yellow ●, Green ■).',
      'Lock in your pick as quickly as possible for max speed points.',
      'Answer consecutively right to build streak multipliers!',
    ],
    HostComponent: QuizGame,
    ControllerComponent: QuizController,
    inputEvents: ['QUIZ_ANSWER'],
    lifecycle: {
      init: () => {},
      cleanup: () => {},
    },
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
    instructions: [
      'Secret Drawer is selected; private secret word appears on their phone.',
      'Drawer sketches with fingers in real-time vector strokes.',
      'Guessers view the TV stream and type guesses in mobile live chat.',
      'Faster correct guesses earn speed points for guesser and drawer.',
    ],
    HostComponent: DrawGame,
    ControllerComponent: DrawController,
    inputEvents: ['DRAW_STROKE', 'DRAW_CLEAR', 'DRAW_GUESS'],
    lifecycle: {
      init: () => {},
      cleanup: () => {},
    },
  },
  {
    id: 'nitro',
    title: 'Nitro Mayhem',
    badge: '3D CANYON DRIFT RACER',
    icon: '🏎️',
    minPlayers: 1,
    maxPlayers: 4,
    color: '#ff7a22',
    borderColor: 'rgba(255, 122, 34, 0.6)',
    buttonClass: 'arcade-btn',
    buttonStyle: {
      background: 'linear-gradient(135deg, #ff7a22, #ea580c)',
      color: '#ffffff',
      boxShadow: '0 6px 20px rgba(255, 122, 34, 0.4)',
    },
    description: 'Stylized sunset canyon drift racing! Carve through winding red-rock mountain passes, pull high-speed sideways drifts with billowing tire smoke & skidmarks, and chase down rival supercars.',
    instructions: [
      'Smartphone Steer: Tilt your phone or use the virtual steering wheel/thumbstick to turn.',
      'Smartphone Drive: Hold the green GAS pedal to accelerate smoothly.',
      'Smartphone Brake & Reverse: Tap or hold the red BRAKE pedal to slow down or reverse.',
      'Drift Slide: Tap the orange DRIFT button while cornering to initiate high-speed sideways slides.',
      'Nitro Surge: Hold the cyan BOOST button to unleash 200+ KM/H boost speed.',
      'Host Display: Watch the race leaderboard, canyon track, and speedometer on the main screen.',
    ],
    HostComponent: NitroGame,
    ControllerComponent: NitroController,
    inputEvents: ['JOYSTICK', 'BTN_DOWN', 'BTN_UP', 'TILT_STEER', 'STEER'],
    lifecycle: {
      init: () => {},
      cleanup: () => {},
    },
  },
];

export const getGameById = (id) => GAMES.find((g) => g.id === id);
