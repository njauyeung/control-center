/** What the answer buttons do for each agent's items. */
export type Words = {
  /** How you approve: tick it, copy the text, or press send. */ how: "check" | "copy" | "send";
  /** One line above the cards. */ means: string;
  /** What Pending says after each answer. */ approve: string; skip: string;
  /** Asked first, when it can't be undone. */ sure?: string; skipSure?: string;
  /** A third answer, for items the owner can finish without a bot. */ manual?: string;
};
export const WORDS: Record<string, Words> = {
  "contact-pipeline": { how: "check", approve: "Approved", skip: "Deleted", means: "The check mark adds the person to Attio." },
  "email-outreach": { how: "send", approve: "Approved to send", skip: "Deleted", means: "The arrow sends the email exactly as written.", sure: "Send this email exactly as written? Duet may ask you once more first." },
  "linkedin-outreach": { how: "copy", approve: "Copied and approved", skip: "Deleted", means: "Copying a message approves it and logs it as sent. Paste it on LinkedIn yourself." },
  "linkedin-comments": { how: "copy", approve: "Copied and approved", skip: "Deleted", means: "Copying a comment approves it and saves your wording. Paste it on LinkedIn yourself." },
  "x-comments": { how: "copy", approve: "Copied and approved", skip: "Deleted", means: "Copying a reply approves it and saves your wording. Paste it on X yourself." },
  "x-ideas": { how: "check", approve: "Sent to x-posts", skip: "Skipped", means: "The check mark sends the idea to x-posts to draft. Nothing is posted." },
  "x-posts": { how: "send", approve: "Approved to post", skip: "Skipped", means: "The arrow posts this exact text on X.", sure: "Post this exact text on X?" },
  preferences: { how: "check", approve: "Made permanent", skip: "Deleted", means: "The check mark makes it permanent for every bot. Add a comment to change it first, or send only the comment to get it rewritten.", skipSure: "Delete this preference? Its entry in your preferences goes too." },
  jobs: {
    how: "check", approve: "Apply for me", manual: "Applied myself", skip: "Deleted",
    means: "The check mark applies for you, the pencil means you applied yourself, and the X deletes it.",
    sure: "Apply to this role for you? It uses your saved resume and answers, and stops if the form needs you.", skipSure: "Delete this role? It leaves your tracker, its documents folder is deleted, and it won’t be suggested again.",
  },
};
export const PLAIN: Words = { how: "check", approve: "Approved", skip: "Deleted", means: "" };
