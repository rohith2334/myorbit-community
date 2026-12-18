const avatarEmojis = ['🦊', '🐼', '🐨', '🐸', '🦋', '🐯', '🐻', '🐧', '🐙', '🦄'];
const avatarColors = ['#FCE4D6', '#E3F2FD', '#E8F5E9', '#F3E5F5', '#FFF3CD', '#DFF5F0', '#FCE4EC', '#E8EAF6', '#E0F7FA', '#F1F8E9'];

export function getPersonAvatar(person) {
  const seed = person.id || person.name || 'person';
  const hash = [...seed].reduce((value, character) => (
    (value * 31 + character.charCodeAt(0)) >>> 0
  ), 0);
  const index = hash % avatarEmojis.length;
  const hasCustomColor = person.color && person.color.toLowerCase() !== '#a8d5f2';

  return {
    emoji: avatarEmojis[index],
    backgroundColor: hasCustomColor ? person.color : avatarColors[index],
  };
}
