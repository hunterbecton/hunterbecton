import type { ImageMetadata } from 'astro';

import shaders from '../assets/shaders.jpg';
import flightDeck from '../assets/flight-deck.jpg';
import bones from '../assets/bones.jpg';

import skillthrive from '../assets/projects/skillthrive-1-v2.jpg';
import challenges from '../assets/projects/skillthrive-2-v2.jpg';
import dashboard from '../assets/projects/skillthrive-3-v2.jpg';
import editor from '../assets/projects/skillthrive-4-v2.jpg';
import codeSlider from '../assets/projects/codeslider-1.jpg';
import preview from '../assets/projects/codeslider-2.jpg';
import theme from '../assets/projects/codeslider-3.jpg';
import vidroad from '../assets/projects/vidroad-1.jpg';
import blog from '../assets/projects/vidroad-2.jpg';
import services from '../assets/projects/vidroad-3.jpg';

interface Artwork {
  src: ImageMetadata;
  alt: string;
}

export interface Project {
  slug: string;
  title: string;
  summary: string;
  story: string[];
  tools: string;
  cover: Artwork;
  url?: `https://${string}`;
  gallery?: Artwork[];
  role?: string;
  started?: number;
}

export const featured: (Project & { teaser: string })[] = [
  {
    slug: 'shaders',
    title: 'Shaders',
    teaser: 'React components for WebGPU effects. Drop in a gradient or dot field without writing a shader.',
    summary: 'React components for WebGPU effects',
    story: [
      'Say you want the northern lights behind a headline. With Shaders, you can put an Aurora component inside a ShaderScene and let WebGPU draw it.',
      'I also wanted a way to work one level deeper. Shaders exposes the same Three.js functions I used to make the components, so you can combine them into an effect of your own.',
    ],
    tools: 'React, WebGPU, Three.js TSL',
    cover: { src: shaders, alt: 'Fine orange and blue threads folding into a wave of light' },
  },
  {
    slug: 'flight-deck',
    title: 'Flight Deck',
    teaser: 'A toolkit for coding with agents, from a rough idea through the final code review.',
    summary: 'A toolkit for coding with agents',
    story: [
      'Sometimes I start a coding session with a question. Other times I have a ticket ready to build. I made Flight Deck to help me work with an agent at either stage.',
      'For a rough idea, I can ask the agent to sketch a few approaches and talk through the tradeoffs. For a well-defined task, Autopilot can pick up a Linear issue, make the change, and open a pull request for me to review.',
    ],
    tools: 'Claude, Linear, GitHub',
    cover: { src: flightDeck, alt: 'A white delta-wing jet leaving two trails across a deep blue sky' },
  },
  {
    slug: 'bones',
    title: 'Bones',
    teaser: 'CSS turns empty fields into loading skeletons, so you only build each layout once.',
    summary: 'CSS skeletons for loading states',
    story: [
      'A profile can load a name before it loads a bio. Replacing the entire card with a loading screen hides the name, and a separate skeleton means keeping two layouts in sync.',
      'Bones uses CSS to draw placeholders in the empty fields of the original card. Each one disappears when its content arrives. The name can show up right away, and the buttons stay usable.',
    ],
    tools: 'CSS, HTML',
    cover: { src: bones, alt: 'Sunlight falling across a repeating grid of concrete openings' },
  },
];

export const archive: Project[] = [
  {
    slug: 'skillthrive',
    title: 'Skillthrive',
    summary: 'Code challenges for web developers',
    story: [
      'Skillthrive gives developers a design and the assets to build it. I designed and built the site where people choose a challenge, work through a project, and keep track of their submissions.',
    ],
    tools: 'Next.js, Supabase',
    role: 'Design and development',
    started: 2020,
    url: 'https://www.skillthrive.com?ref=hunterbecton',
    cover: { src: skillthrive, alt: 'Skillthrive homepage with a code sample beside a furniture storefront' },
    gallery: [
      { src: challenges, alt: 'Challenge library with filters and project previews' },
      { src: dashboard, alt: 'Member dashboard and project submissions' },
      { src: editor, alt: 'Blog editor for a CSS Flexbox guide' },
    ],
  },
  {
    slug: 'codeslider',
    title: 'CodeSlider',
    summary: 'Animated code snippets',
    story: [
      'CodeSlider turns a sequence of code samples into a video. Each slide holds one step of an explanation. You can edit the code, preview the transitions, and export the result.',
    ],
    tools: 'Next.js, Lambda, Remotion',
    role: 'Design and development',
    started: 2024,
    url: 'https://www.codeslider.com?ref=hunterbecton',
    cover: { src: codeSlider, alt: 'CodeSlider editor showing JavaScript on two slides' },
    gallery: [
      { src: preview, alt: 'Video preview of a code transition in CodeSlider' },
      { src: theme, alt: 'CSS snippet in a purple editor theme' },
    ],
  },
  {
    slug: 'vidroad',
    title: 'Vidroad',
    summary: 'On-demand video production for software companies',
    story: [
      'Vidroad helped software teams show their products in action. My work focused on video marketing, from product walkthroughs to educational content.',
    ],
    tools: 'After Effects, Premiere',
    role: 'Video marketing',
    started: 2023,
    cover: { src: vidroad, alt: 'Vidroad homepage with a product video' },
    gallery: [
      { src: blog, alt: 'Vidroad articles about video marketing' },
      { src: services, alt: 'Overview of video production services' },
    ],
  },
];

export const projects = [...featured, ...archive];
