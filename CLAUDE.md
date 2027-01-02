# Project Rules

## Language

- **Commit messages** must be written exclusively in English (subject and body).
- **Code** must be written exclusively in English: identifiers (variables, functions, classes, files), code comments, and log messages.
- User-facing UI text is exempt and may stay in the language the app targets.

## Writing Style (ASD-STE100)

Write English prose in the style of ASD-STE100 Simplified Technical English.

**Applies to:** documentation, code comments, commit messages, and pull request descriptions.

**Does not apply to:** UI text, identifiers, log messages, quoted text, and chat replies. Do not rewrite existing text only to make it agree with these rules.

Rules:

- **Sentence length:** use a maximum of 20 words in an instruction and 25 words in a description.
- **One idea:** put only one instruction or one topic in each sentence.
- **Paragraphs:** use a maximum of 6 sentences.
- **Voice:** use the active voice. Write instructions in the imperative.
- **Tenses:** use the simple present, simple past, or simple future. Do not use "-ing" verb forms, unless they are part of a technical name.
- **Words:** use short, common words. Use one word for one meaning, and do not use synonyms for variety.
- **Noun clusters:** use a maximum of 3 nouns in a row.
- **Completeness:** keep articles ("the", "a") and do not use contractions.
- **Conditions:** put the condition before the instruction ("If the test fails, read the log.").
- **Lists:** use a vertical list for 3 or more steps or items.
- **Technical names:** keep code terms, product names, and domain terms (for example "voucher", "manifest") unchanged.

Commit subjects keep the Conventional Commits format and can omit articles.

If a rule makes the text less accurate, keep the text accurate.

Example:

- Bad: "When saving, the voucher's validity should be getting checked prior to the booking being persisted."
- Good: "Check the voucher before you save the booking."
