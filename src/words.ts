/** What the answer buttons do for each agent's items. */
export type Words = {
  /** How you approve: tick it, copy the text, or press send. */ how: "check" | "copy" | "send";
  /** One line above the cards. */ means: string;
  /** What Pending says after each answer. */ approve: string; skip: string;
  /** Shown before the batch goes out, when it can't be undone. */ sure?: string; skipSure?: string;
  /** A third answer, for items the owner can finish without a bot. */ manual?: string;
};
export const WORDS: Record<string, Words> = {
  "contact-pipeline": { how: "check", approve: "Approved", skip: "Delete", means: "The check mark adds the person to Attio." },
  "email-outreach": { how: "send", approve: "Approved to send", skip: "Delete", means: "The arrow approves the email exactly as written.", sure: "The email goes out exactly as written." },
  "linkedin-outreach": { how: "copy", approve: "Copied and approved", skip: "Delete", means: "Copying a message approves it and logs it as sent. Paste it on LinkedIn yourself." },
  "linkedin-comments": { how: "copy", approve: "Copied and approved", skip: "Delete", means: "Copying a comment approves it and saves your wording. Paste it on LinkedIn yourself." },
  "x-comments": { how: "copy", approve: "Copied and approved", skip: "Delete", means: "Copying a reply approves it and saves your wording. Paste it on X yourself." },
  "x-ideas": { how: "check", approve: "Approved for x-posts", skip: "Skip", means: "The check mark sends the idea to x-posts to draft. Nothing is posted." },
  "x-posts": { how: "send", approve: "Approved to post", skip: "Skip", means: "The arrow approves this exact text for X.", sure: "The exact text is posted on X." },
  preferences: { how: "check", approve: "Make permanent", skip: "Delete", means: "The check mark makes it a rule in my-preferences for every bot. Add a comment to change it first, or send only the comment to get it rewritten.", skipSure: "Its entry in your preferences is deleted too." },
  handoffs: { how: "send", approve: "Approved to hand over", skip: "Delete", means: "The arrow approves the task exactly as written. You can change the words first." },
  "agent-fixes": { how: "check", approve: "Make the change", skip: "Delete", means: "The check mark changes that one agent’s own instructions in my-agents. Add a comment to change it first, or send only the comment to get it rewritten." },
  jobs: {
    how: "check", approve: "Apply for me", manual: "Applied myself", skip: "Delete",
    means: "The check mark applies for you, the pencil means you applied yourself, and the X deletes it.",
    sure: "It applies with your saved resume and answers, and stops if the form needs you.", skipSure: "The role leaves your tracker, its documents folder is deleted, and it won’t be suggested again.",
  },
};
export const PLAIN: Words = { how: "check", approve: "Approved", skip: "Delete", means: "" };
