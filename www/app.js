
const people = document.querySelectorAll('.person');
const nameEl = document.getElementById('chatName');
const typeEl = document.getElementById('chatType');
const messages = document.getElementById('messages');

let current = 'Alex';

const replies = {
  Alex: [
    'That sounds interesting. Tell me more!',
    'I’m here to chat. What happened next?',
    'Nice! What do you enjoy most about that?'
  ],
  Sofia: [
    'I’d love to hear more about that.',
    'That sounds lovely! How did it make you feel?',
    'I’m listening. Tell 

  addMessage(value, 'user');
  input.value = '';

  setTimeout(() => {
    const options = replies[current];
    const reply = options[Math.floor(Math.random() * options.length)];
    addMessage(reply, 'ai');
  }, 450);
});

function addMessage(text, kind) {
  const bubble = document.createElement('div');
  bubble.className = `bubble ${kind}`;
  bubble.textContent = text;

  messages.appendChild(bubble);
  messages.scrollTop = messages.scrollHeight;
}

document.getElementById('callButton').addEventListener('click', () => {
  document.getElementById('callNote').textContent =
    'This is only a visual preview. Real-time AI voice and video are not connected yet.';
});
