// Tags are lists in the API and comma-separated text in the forms.

/** ['goa', 'trip'] → 'goa, trip' */
export function joinTags(tags) {
  if (Array.isArray(tags)) return tags.join(', ');
  return tags ?? '';
}

/** 'goa, trip,' → ['goa', 'trip'] (the server tidies case and repeats). */
export function splitTags(text) {
  if (Array.isArray(text)) return text;
  return (text ?? '').split(',').map((t) => t.trim()).filter(Boolean);
}
