import { useEffect, useRef, useState, type FormEvent } from 'react';
import { contactSupport } from '../store.js';

// Floating support chat (bottom-right). A guided conversation collects the
// issue and details, then emails the support team. Password resets are
// issued manually after verification — never automatically from here.
type Step = 'issue' | 'name' | 'email' | 'cafeteria' | 'location' | 'details' | 'sending' | 'done' | 'error';

const ISSUES = ['Forgot password', 'Cannot log in', 'Payment problem', 'Other help'];
const HELPLINE = (import.meta.env.VITE_SUPPORT_PHONE as string | undefined) || '';

export default function SupportChat() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('issue');
  const [input, setInput] = useState('');
  const [data, setData] = useState({ issue: '', name: '', email: '', cafeteria: '', location: '', details: '' });
  const [messages, setMessages] = useState<Array<{ from: 'bot' | 'user'; text: string }>>([
    { from: 'bot', text: 'Hello! What help do you need?' },
  ]);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, open]);

  function say(from: 'bot' | 'user', text: string) {
    setMessages((m) => [...m, { from, text }]);
  }

  async function submit(finalData: typeof data) {
    setStep('sending');
    say('bot', 'Sending your request to our support team…');
    try {
      await contactSupport({
        name: finalData.name, email: finalData.email,
        cafeteria: finalData.cafeteria, location: finalData.location,
        issue: `${finalData.issue}${finalData.details ? ` — ${finalData.details}` : ''}`,
      });
      setStep('done');
      say('bot', finalData.issue === 'Forgot password'
        ? 'Thank you. We will verify your details and send a password reset link to your email. You can reset your password from that link.'
        : 'Thank you for contacting us. Our support team will contact you by email after checking your details.');
      if (HELPLINE) say('bot', `If it still does not work, call our helpline: ${HELPLINE}`);
    } catch (err) {
      setStep('error');
      say('bot', err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    }
  }

  function chooseIssue(issue: string) {
    const next = { ...data, issue };
    setData(next);
    say('user', issue);
    say('bot', 'Please tell me your name.');
    setStep('name');
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const value = input.trim();
    if (!value) return;
    setInput('');
    say('user', value);
    const next = { ...data };
    if (step === 'name') { next.name = value; say('bot', 'What is your email address?'); setStep('email'); }
    else if (step === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { say('bot', 'That email looks incorrect. Please enter a valid email.'); return; }
      next.email = value; say('bot', 'What is your cafeteria name?'); setStep('cafeteria');
    }
    else if (step === 'cafeteria') { next.cafeteria = value; say('bot', 'Where is your cafeteria located?'); setStep('location'); }
    else if (step === 'location') {
      next.location = value;
      if (next.issue === 'Other help' || next.issue === 'Payment problem') {
        say('bot', 'Please describe the problem in a few words.'); setStep('details');
      } else { setData(next); void submit(next); return; }
    }
    else if (step === 'details') { next.details = value; setData(next); void submit(next); return; }
    setData(next);
  }

  return (
    <>
      <button type="button" aria-label="Contact support"
        onClick={() => setOpen(!open)}
        className="fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#0e7c6b] text-2xl text-white shadow-lg hover:bg-[#0a5f52]">
        🤖
      </button>
      {open && (
        <div className="fixed bottom-24 right-5 z-50 flex h-[480px] w-[min(360px,calc(100vw-40px))] flex-col overflow-hidden rounded-2xl border border-[#e2e8e4] bg-white shadow-2xl">
          <div className="bg-[#0d2b26] px-4 py-3 text-white">
            <p className="font-semibold">Support Assistant</p>
            <p className="text-xs opacity-80">We usually reply by email</p>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {messages.map((m, i) => (
              <div key={i} className={m.from === 'user' ? 'text-right' : 'text-left'}>
                <span className={`inline-block max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.from === 'user' ? 'bg-[#0e7c6b] text-white' : 'bg-[#f4f6f5] text-[#17251f]'}`}>
                  {m.text}
                </span>
              </div>
            ))}
            {step === 'issue' && (
              <div className="flex flex-wrap gap-2 pt-1">
                {ISSUES.map((issue) => (
                  <button key={issue} type="button" onClick={() => chooseIssue(issue)}
                    className="rounded-full border border-[#0e7c6b] px-3 py-1.5 text-sm text-[#0e7c6b] hover:bg-[#0e7c6b] hover:text-white">
                    {issue}
                  </button>
                ))}
              </div>
            )}
            <div ref={bottomRef} />
          </div>
          {step !== 'issue' && step !== 'sending' && step !== 'done' && (
            <form onSubmit={handleSubmit} className="flex gap-2 border-t border-[#e2e8e4] p-3">
              <input value={input} onChange={(e) => setInput(e.target.value)}
                placeholder="Type here…" autoFocus
                className="flex-1 rounded-lg border border-[#e2e8e4] px-3 py-2 text-sm outline-none focus:border-[#0e7c6b]" />
              <button type="submit" className="btn btn-primary btn-small">Send</button>
            </form>
          )}
        </div>
      )}
    </>
  );
}
