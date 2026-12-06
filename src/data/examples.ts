import type { LessonScript } from '../types/lesson';

export interface ExamplePrompt {
  id: string;
  subject: string;
  topicArea: string;
  title: string;
  prompt: string;
}

export const EXAMPLE_PROMPTS: ExamplePrompt[] = [
  {
    id: 'math',
    subject: 'Math',
    topicArea: 'Algebra & Graphs',
    title: 'Why does y = x^2 - 4 cross the x-axis at -2 and 2?',
    prompt:
      'Explain visually how the quadratic function y = x^2 - 4 works, how to find its vertex and x-intercepts, and graph it clearly.',
  },
  {
    id: 'physics',
    subject: 'Physics',
    topicArea: 'Mechanics',
    title: 'How do forces balance on an inclined plane?',
    prompt:
      'Break down gravity into parallel and perpendicular components on a ramp, showing normal force and friction with a clear free-body diagram.',
  },
  {
    id: 'biology',
    subject: 'Biology',
    topicArea: 'Cell Energy',
    title: 'How does photosynthesis turn sunlight into glucose?',
    prompt:
      'Walk step by step through how water, carbon dioxide, and sunlight enter a chloroplast to produce glucose and release oxygen.',
  },
  {
    id: 'astronomy',
    subject: 'Astronomy',
    topicArea: 'Orbital Mechanics',
    title: 'Why do planets stay in elliptical orbits instead of falling into the Sun?',
    prompt:
      'Explain how forward orbital velocity and solar gravity combine to keep a planet moving in an elliptical path around the Sun.',
  },
  {
    id: 'chemistry',
    subject: 'Chemistry',
    topicArea: 'Acid-Base Reactions',
    title: 'What happens during neutralization between HCl and NaOH?',
    prompt:
      'Draw how hydrogen ions and hydroxide ions combine to form water while sodium and chloride ions form salt during neutralization.',
  },
];

/**
 * Deterministic handcrafted interactive sample lesson covering all draw primitives
 * (text, rect, circle, line, arrow, and a mathjs-evaluated graph) plus a 3-question quiz.
 */
export const SAMPLE_LESSON: LessonScript = {
  title: 'Understanding Quadratic Curves: y = x² − 4',
  steps: [
    {
      narration:
        'A quadratic equation creates a smooth U-shaped curve called a parabola. Today we will unpack y equals x squared minus 4 from the ground up.',
      draw: [
        { type: 'text', x: 64, y: 74, content: 'Quadratic Curve: y = x² − 4', size: 30, color: '#1C1F26' },
        { type: 'line', x1: 64, y1: 92, x2: 470, y2: 92, color: '#1D4ED8' },
        {
          type: 'rect',
          x: 64,
          y: 132,
          width: 240,
          height: 92,
          label: 'Input: x',
          color: '#1D4ED8',
          fill: '#EFF6FF',
        },
        {
          type: 'arrow',
          x1: 314,
          y1: 178,
          x2: 392,
          y2: 178,
          label: 'square & subtract 4',
          color: '#1C1F26',
        },
        {
          type: 'rect',
          x: 404,
          y: 132,
          width: 250,
          height: 92,
          label: 'Output: y = x² − 4',
          color: '#0F766E',
          fill: '#F0FDFA',
        },
      ],
    },
    {
      narration:
        'Because squaring any number makes it zero or positive, x squared is always at least zero. Subtracting 4 shifts the lowest point—the vertex—down to zero comma negative 4.',
      draw: [
        {
          type: 'circle',
          cx: 790,
          cy: 178,
          r: 68,
          label: 'Vertex (0, -4)',
          color: '#B45309',
          fill: '#FEF3C7',
        },
        {
          type: 'arrow',
          x1: 662,
          y1: 178,
          x2: 716,
          y2: 178,
          label: 'min at x = 0',
          color: '#B45309',
        },
        {
          type: 'text',
          x: 64,
          y: 280,
          content: 'Check symmetry: (-2)² − 4 = 0   and   (2)² − 4 = 0',
          size: 20,
          color: '#1C1F26',
        },
      ],
    },
    {
      narration:
        'Now let us plot the exact curve y equals x squared minus 4. Notice how the parabola is symmetric across the y-axis and crosses the x-axis right at negative 2 and positive 2.',
      clearBoard: true,
      draw: [
        { type: 'text', x: 64, y: 58, content: 'Live Graph: y = x² − 4', size: 28, color: '#1C1F26' },
        {
          type: 'graph',
          expression: 'x^2 - 4',
          xRange: [-4, 4],
          yRange: [-6, 12],
          x: 88,
          y: 94,
          width: 530,
          height: 365,
          label: 'y = x² − 4',
          color: '#1D4ED8',
        },
        {
          type: 'rect',
          x: 664,
          y: 112,
          width: 276,
          height: 102,
          label: 'Roots: x = −2, x = 2',
          color: '#0F766E',
          fill: '#F0FDFA',
        },
        {
          type: 'rect',
          x: 664,
          y: 244,
          width: 276,
          height: 102,
          label: 'Vertex: (0, −4)',
          color: '#B45309',
          fill: '#FEF3C7',
        },
        {
          type: 'text',
          x: 664,
          y: 396,
          content: 'Factored: (x − 2)(x + 2)',
          size: 19,
          color: '#1D4ED8',
        },
      ],
    },
    {
      narration:
        'Why do both x equals negative 2 and positive 2 give zero? Because factoring x squared minus 4 gives x minus 2 times x plus 2. If either factor equals zero, the whole product is zero.',
      draw: [
        {
          type: 'arrow',
          x1: 662,
          y1: 164,
          x2: 492,
          y2: 332,
          label: 'root at (2, 0)',
          color: '#0F766E',
        },
        {
          type: 'text',
          x: 664,
          y: 442,
          content: 'Constant −4 shifts the U-curve down by 4.',
          size: 16,
          color: '#475569',
        },
      ],
    },
  ],
  summaryNotes: [
    'A quadratic function of the form y = x² + c draws a symmetric U-shaped parabola.',
    'The constant −4 shifts the vertex vertically from (0, 0) down to (0, −4).',
    'Setting y = 0 gives x² − 4 = (x − 2)(x + 2) = 0, so the x-intercepts (roots) are x = −2 and x = 2.',
    'Because (−x)² = x², inputs equidistant from 0 always produce the same output y.',
  ],
  quiz: [
    {
      question: 'Where is the lowest point (vertex) of the parabola y = x² − 4?',
      options: ['(0, 4)', '(0, −4)', '(2, 0)', '(−2, 0)'],
      answerIndex: 1,
      explanation:
        'Since x² is smallest when x = 0, the minimum value is y = 0² − 4 = −4, placing the vertex at (0, −4).',
    },
    {
      question: 'What are the x-intercepts (roots) where y = x² − 4 crosses the x-axis?',
      options: ['x = −4 and x = 4', 'x = 0 and x = 4', 'x = −2 and x = 2', 'x = −1 and x = 1'],
      answerIndex: 2,
      explanation:
        'Factoring x² − 4 = (x − 2)(x + 2) = 0 shows that y equals 0 at x = −2 and x = 2.',
    },
    {
      question: 'If we changed the equation to y = x² − 9, where would the new x-intercepts be?',
      options: ['x = −3 and x = 3', 'x = −9 and x = 9', 'x = 0 and x = −9', 'x = −4.5 and x = 4.5'],
      answerIndex: 0,
      explanation:
        'Solving x² − 9 = 0 gives x² = 9, so x = −3 and x = 3.',
    },
  ],
};
