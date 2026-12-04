// The Hollow-only catalogue files (<language>/<namespace>.hollow.ts): strings about the story, District 7 and judge
// mode, merged into their namespace by i18n.ts. The field build (npm run build:field) loads hollow.field.ts in place of
// this module, so none of them ships there (vite.config.ts, FIELD_ALIAS). Outside src/core.
export default import.meta.glob<Record<string, string>>('./*/*.hollow.ts', { eager: true, import: 'default' });
