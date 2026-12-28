/** What the answer buttons say for each agent's items, and what pressing them does. */
export type Words = {
  approve: string; means: string; skip: string;
  /** Asked before approving or skipping, when it can't be undone. */ sure?: string; skipSure?: string;
  /** A third answer, for items the owner can finish without a bot. */ manual?: string;
};
export const WORDS: Record<string, Words> = {
  "contact-pipeline": { approve: "Approve", means: "Adds this person to Attio, with their notes.", skip: "Skip" },
  "email-outreach": { approve: "Approve to send", means: "Duet sends exactly this email from your inbox. It may ask you for one more yes first.", skip: "Delete", sure: "Approve this email exactly as written? Duet sends it, and may ask you once more first." },
  "linkedin-outreach": { approve: "I sent this", means: "Logs it as sent, with the wording here. You send it on LinkedIn yourself.", skip: "Drop" },
  "linkedin-comments": { approve: "Approve and log", means: "Saves your wording next to the first draft in my-voice. It doesn’t post, so copy it and post it on LinkedIn yourself.", skip: "Delete" },
  "x-comments": { approve: "Approve and log", means: "Saves your wording next to the first draft in my-voice. It doesn’t post, so copy it and post it on X yourself.", skip: "Delete" },
  jobs: {
    approve: "Apply for me", manual: "I applied myself", skip: "Delete",
    means: "Apply for me prepares the application and submits it if it can. If the form needs you, it stops and tells you what is left.",
    sure: "Apply to this role for you? It uses your saved resume and answers.", skipSure: "Delete this role? It leaves your tracker, its documents folder is deleted, and it won’t be suggested again.",
  },
};
export const PLAIN: Words = { approve: "Approve", means: "Carries on with this item.", skip: "Skip" };
