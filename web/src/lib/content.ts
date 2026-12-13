// Prompts, trainings and crisis lines – the same content as the iOS app (CheckInTemplate.swift,
// TrainingCatalog.swift, CrisisHelpView.swift). Texts are English source strings; the UI translates
// them with t() (see i18n.ts). Ids are stored with answers: never rename an existing id.

import type { EntryKind } from './model';

export interface CheckInPrompt {
  id: string;
  text: string;
  style: 'text' | 'yesNo';
}

export interface CheckInSection {
  id: string;
  title: string;
  prompts: CheckInPrompt[];
}

export interface CheckInTemplate {
  kind: Extract<EntryKind, 'morning' | 'evening'>;
  intro: string;
  sections: CheckInSection[];
}

const text = (id: string, t: string): CheckInPrompt => ({ id, text: t, style: 'text' });
const yesNo = (id: string, t: string): CheckInPrompt => ({ id, text: t, style: 'yesNo' });

export const MORNING: CheckInTemplate = {
  kind: 'morning',
  intro: 'Start the day with a moment for yourself.',
  sections: [
    {
      id: 'outlook',
      title: 'Today',
      prompts: [
        text('morning.lookForward', 'What can I look forward to today?'),
        text('morning.grateful', 'What can I be grateful for?'),
      ],
    },
    {
      id: 'safety',
      title: 'I am safe',
      prompts: [
        yesNo('safety.food', 'Do I have enough to eat?'),
        yesNo('safety.place', 'Am I safe where I am?'),
        yesNo('safety.sleep', 'Do I have a place to sleep?'),
        yesNo('safety.pain', 'Am I free of pain?'),
      ],
    },
  ],
};

export const EVENING: CheckInTemplate = {
  kind: 'evening',
  intro: 'Look back on what went well today.',
  sections: [
    {
      id: 'success',
      title: 'What went well',
      prompts: [
        text('evening.wentWell', 'What went well for me today?'),
        text('evening.proud', 'I can be proud of myself because…'),
        text('evening.didWell', 'This is something I did really well:'),
        text('evening.great', 'I did a great job at…'),
      ],
    },
  ],
};

export const CHECK_INS: CheckInTemplate[] = [MORNING, EVENING];

export function checkInTemplate(kind: string): CheckInTemplate | undefined {
  return CHECK_INS.find((t) => t.kind === kind);
}

/** Morning until 15:00, evening after – like the iOS app. */
export function suggestedCheckIn(date = new Date()): 'morning' | 'evening' {
  return date.getHours() < 15 ? 'morning' : 'evening';
}

export interface Exercise {
  id: string;
  title: string;
  instructions: string;
  minutes: number;
}

export interface Training {
  id: string;
  title: string;
  summary: string;
  icon: string;
  exercises: Exercise[];
}

export const TRAININGS: Training[] = [
  {
    id: 'safety',
    title: 'Feeling safe',
    summary: 'Exercises that help your body and mind notice: right now I am safe.',
    icon: 'shield',
    exercises: [
      {
        id: 'safety.grounding54321',
        title: '5-4-3-2-1 grounding',
        instructions: 'Name 5 things you see, 4 you can touch, 3 you hear, 2 you smell and 1 you taste.',
        minutes: 5,
      },
      {
        id: 'safety.safePlace',
        title: 'My safe place',
        instructions: 'Imagine a place where you feel completely safe. Describe it in as much detail as you can.',
        minutes: 10,
      },
      {
        id: 'safety.basicNeeds',
        title: 'Basic needs check',
        instructions: 'Go through food, shelter, sleep and pain. Write down what is already taken care of today.',
        minutes: 5,
      },
    ],
  },
  {
    id: 'resilience',
    title: 'Resilience',
    summary: 'Strengthen what helps you cope with difficult times.',
    icon: 'leaf',
    exercises: [
      {
        id: 'resilience.threeGoodThings',
        title: 'Three good things',
        instructions: 'Write down three things that went well today and why they happened.',
        minutes: 5,
      },
      {
        id: 'resilience.strengths',
        title: 'My strengths',
        instructions: 'Remember a difficult situation you got through. Which of your strengths helped you?',
        minutes: 10,
      },
      {
        id: 'resilience.boxBreathing',
        title: 'Box breathing',
        instructions: 'Breathe in for 4 seconds, hold for 4, breathe out for 4, hold for 4. Repeat for a few minutes.',
        minutes: 3,
      },
    ],
  },
];

export function training(id: string): Training | undefined {
  return TRAININGS.find((t) => t.id === id);
}

/** The five-step mood scale stored in `JournalEntry.mood`. */
export const MOODS: { value: number; title: string; emoji: string }[] = [
  { value: 1, title: 'Very low', emoji: '🌧️' },
  { value: 2, title: 'Low', emoji: '🌦️' },
  { value: 3, title: 'Okay', emoji: '⛅' },
  { value: 4, title: 'Good', emoji: '☀️' },
  { value: 5, title: 'Very good', emoji: '✨' },
];

export function mood(value: number | null) {
  return MOODS.find((m) => m.value === value);
}

export interface Hotline {
  id: string;
  name: string;
  detail: string;
  number: string;
}

/** Germany. Further countries follow (see docs/ROADMAP.md, step 3.5). */
export const HOTLINES_DE: Hotline[] = [
  { id: '112', name: 'Emergency', detail: 'Acute danger to life', number: '112' },
  { id: 'ts1', name: 'TelefonSeelsorge', detail: 'Free, anonymous, 24/7', number: '0800 111 0 111' },
  { id: 'ts2', name: 'TelefonSeelsorge', detail: 'Free, anonymous, 24/7', number: '0800 111 0 222' },
  { id: 'ts3', name: 'TelefonSeelsorge', detail: 'Free, anonymous, 24/7', number: '116 123' },
  { id: 'nk', name: 'Nummer gegen Kummer', detail: 'For children and young people', number: '116 111' },
];
