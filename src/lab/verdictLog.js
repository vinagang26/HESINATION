export async function logVerdict(variantId, vs, verdict, note) {
  const response = await fetch('/__lab/verdict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Lab': '1' },
    body: JSON.stringify({ variantId, vs, verdict, note: note.trim() || undefined }),
  });
  if (!response.ok) throw new Error('Verdict not saved');
}
