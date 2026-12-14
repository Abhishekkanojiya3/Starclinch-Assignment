import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ChannelIcon } from '../components/bits';

const TEST_NUMBER = '+1 555-647-8029';

export default function HelpPage() {
  const { user } = useAuth();

  return (
    <div className="page help">
      <h1>How NotifyHub works</h1>
      <p className="muted">
        An admin manages every notification from one table. A <strong>trigger</strong> (an event on the website) sends a
        message on up to three <strong>channels</strong>, each with its own template. Nobody needs to open the
        WhatsApp, email or push provider websites.
      </p>

      <section className="card">
        <h3>1. Log in</h3>
        <ul>
          <li><strong>Admin:</strong> use the admin email and password you were given. You land on <em>Notification Settings</em>.</li>
          <li><strong>Normal user:</strong> <Link to="/register">create an account</Link>. Users see the website side (Home) only.</li>
          <li>The backend runs on a free server that sleeps when idle. The <strong>first request can take up to a minute</strong>; after that it is fast.</li>
        </ul>
      </section>

      <section className="card">
        <h3>2. Set up where <em>you</em> receive messages (Home page)</h3>
        <ul>
          <li><ChannelIcon channel="email" /> <strong>Email:</strong> goes to your login email. Check spam the first time.</li>
          <li><ChannelIcon channel="webpush" /> <strong>Web Push:</strong> click <em>Enable notifications</em> → Allow (Chrome/Edge/Firefox, not incognito).</li>
          <li>
            <ChannelIcon channel="whatsapp" /> <strong>WhatsApp (sandbox):</strong> save your number as <code>+91…</code>.
            Meta's test number only delivers to numbers the project owner added as test recipients. Also send <em>"hi"</em> from
            your WhatsApp to <strong>{TEST_NUMBER}</strong> once; that lets the test number reply for 24 hours.
          </li>
        </ul>
      </section>

      <section className="card">
        <h3>3. Admin: the Notification Settings table</h3>
        <ul>
          <li><strong>Row</strong> = one trigger. <strong>Column</strong> = one channel. <strong>Cell</strong> = one template.</li>
          <li>In each cell: <strong>Create</strong> / <strong>Edit</strong> the template, switch it <strong>On/Off</strong>, and <strong>Test</strong> send it to yourself.</li>
          <li>Use the variable chips (name, email, time, …) to personalise text. WhatsApp uses <code>{'{{1}}'}</code>, <code>{'{{2}}'}</code> mapped to those values.</li>
          <li><strong>WhatsApp</strong> templates are submitted to Meta on save. Click <strong>Sync</strong> until the status is <em>APPROVED</em>. Until then, Test sends the text as a plain message (needs the "hi" step above).</li>
          <li><strong>+ Add trigger</strong> adds a new row; the toggle next to a trigger's name switches the whole row on/off.</li>
          <li><strong>Logs</strong> shows every send attempt with the provider's answer, which helps when something didn't arrive.</li>
        </ul>
      </section>

      <section className="card">
        <h3>4. Fire triggers (Home page)</h3>
        <ul>
          <li><strong>Login</strong> and <strong>Logout</strong> fire when you log in and out.</li>
          <li><strong>Password reset</strong> fires from <em>Forgot password?</em> on the login page.</li>
          <li><strong>Order placed</strong> and <strong>Not logged in for 1 day / 1 week</strong> have <em>Fire now</em> buttons. In real use the inactivity ones are sent automatically by a scheduled check (admin can also click <em>Run inactivity check</em>).</li>
          <li>A trigger sends on a channel only if the trigger is on, that cell has a template, and its toggle is on.</li>
        </ul>
      </section>

      <section className="card">
        <h3>Practice tasks (from the assignment)</h3>
        <ol>
          <li><strong>Task A:</strong> Login row → create WhatsApp, Email and Web Push templates → Sync WhatsApp → Test each.</li>
          <li><strong>Task B:</strong> do the same for a second row (Logout or Not logged in 1 week) with different text.</li>
          <li><strong>Task C:</strong> edit one template and test again; switch a channel off and on.</li>
        </ol>
      </section>

      <section className="card">
        <h3>Task D: in simple words</h3>
        <dl className="qa">
          <dt>What is a trigger?</dt>
          <dd>Anything on the website that should cause a message, e.g. a user logs in, places an order, or hasn't visited for a week.</dd>
          <dt>What are the three channels?</dt>
          <dd>WhatsApp (WhatsApp Cloud API), Email (Brevo here, Postmark-compatible), and Web Push (browser pop-ups via OneSignal).</dd>
          <dt>Why create templates in the admin panel instead of on the provider sites?</dt>
          <dd>One place for every trigger and channel, no provider logins needed, the same steps for every new trigger, and the website code just fires a trigger name while the admin controls the wording and on/off.</dd>
          <dt>What is Web Push?</dt>
          <dd>A notification that pops up from the browser, even when the site isn't open, after the user clicks Allow. No mobile app is needed.</dd>
        </dl>
      </section>

      {!user && <p><Link to="/login" className="btn btn-primary">Go to log in</Link></p>}
    </div>
  );
}
