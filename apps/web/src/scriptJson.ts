/**
 * JSON that cannot end the `<script>` element it is written into: every `<` becomes `<`, which
 * JSON.parse and a JavaScript string literal both read back as `<`. The one place a page turns a
 * value into inline script text, for the head redirect and the inline catalog alike.
 */
export const scriptJson = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c')
