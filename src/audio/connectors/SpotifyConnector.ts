// Spotify plays in its own player. Do not route clips through Web Audio or
// substitute a preview from a different catalog.
export const spotifyPicks = [
  { id: '1eyzqe2QqGZUmfcPZtrIyt', title: 'Midnight City', artist: 'M83' },
  { id: '0DiWol3AO6WpXZgp0goxAV', title: 'One More Time', artist: 'Daft Punk' },
  { id: '2UZZtkoLOg7IHxeTAdPFvd', title: 'Weightless Part 1', artist: 'Marconi Union' },
  { id: '2KejCKgm7l3uefW9cFt8cH', title: 'Nightcall', artist: 'Kavinsky, Angèle, Phoenix' },
  { id: '6Xe9wT5xeZETPwtaP2ynUz', title: 'Levels - Original Version', artist: 'Avicii' },
  { id: '1S6Jq5gWrQlR2peag6ffuw', title: 'Time', artist: 'Hans Zimmer, Martin Jacoby' },
];

export function spotifyPath(input: string): string | null {
  const text = input.trim();
  // Keep only the type and ID. Share links can include personal tracking parameters.
  const match = /^spotify:(track|album|playlist):([a-zA-Z0-9]{22})$/.exec(text)
    ?? /^(?:https:\/\/)?open\.spotify\.com\/(?:intl-[a-z]{2}\/|embed\/)?(track|album|playlist)\/([a-zA-Z0-9]{22})\/?(?:[?#].*)?$/.exec(text);
  return match ? `${match[1]}/${match[2]}` : null;
}
