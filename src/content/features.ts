/** Verified feature lists. Only add something here if it exists and works in the desktop app. */
export const OBSERVER_ACTIONS = [
  { name: "Explain Code", detail: "Understand a selection, a function or a file in plain language." },
  { name: "Fix Code", detail: "Get a proposed fix for a bug or error, as a diff you can review." },
  { name: "Improve Code", detail: "Ask for a readability or performance improvement to a function." },
  { name: "Continue Code", detail: "Draft the next part of what you are writing." },
  { name: "Add Comments", detail: "Generate comments and documentation for your code." },
  { name: "Generate Tests", detail: "Create tests for the code you select, in a separate pane." },
] as const;

export const REVIEW_STEPS = [
  "Describe the change you want.",
  "Review the proposed plan.",
  "Inspect the files it would affect.",
  "Compare the original and proposed code.",
  "Approve or reject the change.",
  "Undo a supported change if you change your mind.",
] as const;

export const HOW_IT_WORKS = [
  {
    title: "Download Proactive AI",
    text: "Install the desktop application on your computer.",
  },
  {
    title: "Open your project",
    text: "Sign in and open an existing project or create a new one.",
  },
  {
    title: "Start building",
    text: "Write and run your code, ask Observer for help and review suggested improvements.",
  },
] as const;
