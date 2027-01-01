import copy from './copy.json';

export interface Project {
  slug: string;
  title: string;
  summary: string;
  story: string[];
  tools: string;
  url?: `https://${string}`;
  light: Light;
  role?: string;
  started?: number;
}

/** How the light behind a project's name looks. */
export interface Light {
  /** Five brand colors, darkest to lightest. The middle one is the main color. */
  colors: [string, string, string, string, string];
  scale: number;
  /** How far each fold is pulled along its length. 1 is round. */
  stretch: number;
  /** Direction of the folds in degrees. 0 is level and 90 is upright. */
  angle: number;
  swirl: number;
  repeat: number;
  /** 0 to 1. Lower values give crisper edges and thinner highlights. */
  softness: number;
  sheen: number;
  speed: number;
}

// Project names can change without changing published URLs.
function project<K extends keyof typeof copy.projects>(slug: K) {
  return { slug, ...copy.projects[slug] };
}

export const featured: Project[] = [
  {
    ...project('shaders'),
    url: 'https://shaders.camp.dev?ref=hunterbecton',
    light: {
      colors: ['#0b0f0d', '#2f3c00', '#a3c100', '#cce288', '#e3f0bd'],
      scale: 1,
      stretch: 1,
      angle: 9,
      swirl: 1,
      repeat: 1,
      softness: 0.8,
      sheen: 0.65,
      speed: 1,
    },
  },
  {
    ...project('flight-deck'),
    url: 'https://flightdeck.camp.dev?ref=hunterbecton',
    light: {
      colors: ['#140e0b', '#221813', '#ff6a1a', '#ffc46b', '#fbf1e8'],
      scale: 0.9,
      stretch: 4,
      angle: 35,
      swirl: 1,
      repeat: 1.25,
      softness: 0.45,
      sheen: 0.9,
      speed: 2,
    },
  },
  {
    ...project('bones'),
    url: 'https://bones.camp.dev?ref=hunterbecton',
    light: {
      colors: ['#101011', '#343436', '#aaaab0', '#efeff0', '#ffffff'],
      scale: 0.8,
      stretch: 6,
      angle: 88,
      swirl: 0.16,
      repeat: 3.2,
      softness: 0.9,
      sheen: 0.8,
      speed: 0.8,
    },
  },
];

export const archive: Project[] = [
  {
    ...project('skillthrive'),
    url: 'https://www.skillthrive.com?ref=hunterbecton',
    light: {
      colors: ['#081210', '#12443a', '#4bc39c', '#99e9ce', '#e0fff6'],
      scale: 1.1,
      stretch: 1.6,
      angle: -26,
      swirl: 0.85,
      repeat: 1.4,
      softness: 0.9,
      sheen: 0.65,
      speed: 0.9,
    },
  },
  {
    ...project('codeslider'),
    url: 'https://www.codeslider.com?ref=hunterbecton',
    light: {
      colors: ['#0e0b19', '#291f64', '#6650da', '#ac9bff', '#eee9ff'],
      scale: 0.95,
      stretch: 2.8,
      angle: 61,
      swirl: 0.5,
      repeat: 1.8,
      softness: 0.6,
      sheen: 0.85,
      speed: 1.25,
    },
  },
];

export const projects = [...featured, ...archive];
