/** A ready cohort the new-study wizard can fill in for someone with no wallets at hand. */
export type SampleCohort = {
  label: string;
  programId: string;
  programName: string;
  inactivityDays: number;
  wallets: string[];
};

/**
 * Wallets that called each program directly and then went quiet, found on 2026-11-29. Each list
 * gave 6 to 10 stopped wallets on that day when read with the latest 50 transactions.
 *
 * The lists age: a wallet stops counting once it uses the program again, or once newer
 * transactions push its last call out of the latest 50. When a sample drafts with fewer than
 * `MIN_STOPPED` stopped wallets, refresh its list.
 */
export const SAMPLE_COHORTS: SampleCohort[] = [
  {
    label: "Mango Markets, quiet 30+ days",
    programId: "4MangoMjqJ2firMokCjjGgoK8d4MXcrgL7XJaL3w6fVg",
    programName: "Mango Markets",
    inactivityDays: 30,
    wallets: [
      "5g6U5MWfNJ9xtrYugRga5XHepK6E23rUVow8SXDXSsP7",
      "BKLMUmxQMGQqEhtMiVYg1Ei8PVEq5RENiJZCZn3rmXsL",
      "8zheoRbZgTZXUfeBid7RtLE9ee7P1bYuA69oc5BbeRXu",
      "EVYuFCGWoda3WSyYdCset1zncV5PUfRYRwKfowWpVAU7",
      "HgjinT1rcgpBvQY2MzM2RvtfyTKudUwiRrxurpkqXxnE",
      "5rYtB6StbYZPsFMVnMDX9qhKWVcVE6KuvuhzqpDDXt4f",
    ],
  },
  {
    label: "Marinade, quiet 14+ days",
    programId: "MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD",
    programName: "Marinade",
    inactivityDays: 14,
    wallets: [
      "2Rx4JofKQ1h23YDpyBUMKGLUCKgtge3Qdq12BZiRfxtU",
      "5LoCXK2LQmkiZmvZougmHW5wRgQeKNuiMvUBkkiRwnek",
      "B9B6wPvEdGdZoj6toGXiMekfDrWfKhQUmmunY4MU7M34",
      "BGvy8pQZKusAVJMoZjrmWVaRJoRkSCQdVERe46bNTRz3",
      "BQdfRy1dFrAwkhicLDbUNLHqJj8daiPrPtk8vbDFesNz",
      "CMG4eDhxZXm2JRujxF22Y7hJccyNJSpaRToKKMbTqHvx",
      "Dkf8F5L897xZR118AUU2sGvpp23rrk4cwLxWkw7VjxAp",
      "ERwHXoM1JFLpWmZoyRo3djYPA7aNhCnWLMkgcQTuLECA",
      "Fb83JvvqzySUdYM8fYW1DewPjdFZtYfKr5bewus92tyE",
      "GkUmR8RYR4bCScHoQM6duH9Tx25PfWAmeSfVkBsmPKuU",
      "HiW4zM9f4iWjoSZ159woXGTfx7P7Efv2jBeTFrTZswHv",
      "cUPoCiiuYLtzcVnKfZtsc5zrpHFwXotucsT6tmQzq5m",
    ],
  },
  {
    label: "Tensor, quiet 21+ days",
    programId: "TSWAPaqyCSx2KABk68Shruf4rp7CxcNi8hAsbdwmHbN",
    programName: "Tensor",
    inactivityDays: 21,
    wallets: [
      "4TajfDrp6E7ADi3ZmZyiYa8bV5deym4Pt3TJRVJrK8g4",
      "8C2qrz2jmNnJx8XvCuCgjAK4XBAy6mmJSTXWJvAh9Wde",
      "E2MRU6MD4Tb3GevM9UqEtMNT4HK5n3RH6hsqpzXetPyj",
      "EWrAr7eu7sWNvHacSGzPyusyFMiDvempcEuvFkNux5Jn",
      "FC36mbq9KXGKGWgzFqN4Botd831QRycuQVZhLh2tRzrh",
      "FeMY7DHFbM3UKedMiZfg28S8zDhpSt3aqnxk191MQVwv",
      "JAsFkMSRwQyWJAXU3MbMmMeHjAVGNxA73jEYJPdiE9Mo",
    ],
  },
];
