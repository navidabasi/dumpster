/** Firebase shows its values as "value", and people copy them just like that. The marks aren't part of it. */
export const clean = (value = ""): string => value.replace(/^[\s"',]+|[\s"',]+$/g, "");
