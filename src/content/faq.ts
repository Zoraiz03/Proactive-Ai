/** Every answer here was checked against the desktop app and backend source. Keep it that way when editing. */
export interface FaqEntry {
  question: string;
  answer: string;
}

export const FAQ: readonly FaqEntry[] = [
  {
    question: "What is Proactive AI?",
    answer:
      "Proactive AI is a desktop code editor with an AI assistant called Observer. You open a project folder on your computer, edit and run code, and ask Observer to explain, fix or improve it. Changes are shown as a diff, and nothing is applied until you accept it.",
  },
  {
    question: "Is Proactive AI a desktop application?",
    answer:
      "Yes. The editor, terminal, project files and Observer all live in the desktop app. This website is for learning about the product and downloading it.",
  },
  {
    question: "Can I use Proactive AI in my browser?",
    answer:
      "No. There is no online editor. Proactive AI is only available as a desktop application.",
  },
  {
    question: "Which operating systems are supported?",
    answer:
      "It is developed and tested on macOS. Windows and Linux builds are planned but have not been tested or released yet. The download page shows what is available right now.",
  },
  {
    question: "Which programming languages can I run?",
    answer:
      "The Run button runs Python, JavaScript (Node.js) and Java files. You can open and edit other text and code files with syntax highlighting, and ask Observer about them, but they cannot be run from the editor.",
  },
  {
    question: "Do I need to install Java, Python or Node.js?",
    answer:
      "Yes. Proactive AI uses what is installed on your computer: Python 3 for Python, Node.js for JavaScript, and a JDK (javac and java) for Java. Java code completion and diagnostics need JDK 25 or newer.",
  },
  {
    question: "Do I need an account?",
    answer:
      "Yes. You sign in to the desktop app with an email and password. You can create the account on this website.",
  },
  {
    question: "Do I need my own AI API key?",
    answer:
      "Not necessarily. Providers can be supplied by the service, and you can also save your own provider key in Settings. Saved keys are stored encrypted on the server. Which providers are available depends on how the service is configured.",
  },
  {
    question: "Can AI automatically change my files?",
    answer:
      "No. Observer proposes changes as a diff, and a change is applied only after you accept it. Accepted changes can be undone. The experimental failed-run explanations only explain; they never edit files or run commands.",
  },
  {
    question: "What information is sent to AI providers?",
    answer:
      "When you ask Observer for help, the code and context you approved in Context Preview are sent through the Proactive AI backend to the AI provider you chose. Cloud AI is not processed on your computer. See the privacy page for details, including the optional automatic features.",
  },
  {
    question: "What is project-aware context?",
    answer:
      "When you ask about code that calls a function defined in another file, Observer can find that definition in your project and offer it as extra context. It appears in Context Preview, where you can inspect or remove it before sending. It works for supported cases and does not claim to understand every file or language.",
  },
  {
    question: "Can I disable automatic assistance?",
    answer:
      "Yes. Automatic failed-run explanations are off until you turn them on for a session. Live assistance and proactive suggestions have their own switches in the Observer panel and Settings.",
  },
  {
    question: "Can I use the IDE without an internet connection?",
    answer:
      "Not reliably. You must sign in, and sign-in and AI requests need a connection. Your project files stay on your computer, but offline use has not been tested, so please don't rely on it.",
  },
];
