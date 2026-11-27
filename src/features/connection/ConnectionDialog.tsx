import { useState } from 'react';
import { Dialog } from '@neo4j-ndl/react/dialog';
import { TextInput } from '@neo4j-ndl/react/text-input';
import { FilledButton } from '@neo4j-ndl/react/filled-button';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import { Banner } from '@neo4j-ndl/react/banner';
import type { ConnectionDetails, ConnectionInput, ConnectionProblem } from '../../neo4j/connectionDetails';
import { validateConnection } from '../../neo4j/connectionDetails';

interface Props {
  details: ConnectionDetails;
  pending: boolean;
  problem: ConnectionProblem | null;
  onConnect: (input: ConnectionInput) => Promise<void>;
  onCancel: () => void;
}
export function ConnectionDialog({ details, pending, problem, onConnect, onCancel }: Props) {
  const [url, setUrl] = useState(details.url);
  const [database, setDatabase] = useState(details.database);
  const [username, setUsername] = useState(details.username);
  const [password, setPassword] = useState('');
  const [validation, setValidation] = useState<string | null>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    try {
      // Read the submitted DOM values too: some password managers autofill without
      // dispatching React change events.
      const fields = new FormData(event.currentTarget);
      const field = (name: string) => String(fields.get(name) ?? '');
      const input = validateConnection({ url: field('connection-url'), database: field('connection-database'), username: field('username'), password: field('password') });
      setValidation(null);
      setUrl(input.url); setDatabase(input.database); setUsername(input.username); setPassword(input.password);
      // Keep the normal login form intact until verification finishes so native
      // password managers can recognize success when the dialog is removed.
      await onConnect(input);
    } catch (error) {
      setValidation(error instanceof Error ? error.message : 'Check the connection fields.');
    } finally { setPassword(''); }
  }
  return (
    <Dialog isOpen onClose={onCancel} size="small" htmlAttributes={{ 'aria-busy': pending }}>
      <Dialog.Header>Connect to Neo4j</Dialog.Header>
      <Dialog.Description>Connect directly to Aura or your self-managed instance.</Dialog.Description>
      <form id="neo4j-connection" name="neo4j-connection" method="post" onSubmit={(event) => { void submit(event); }} autoComplete="on">
        <Dialog.Content><div className="connection-fields">
          <TextInput label="Connection URL" value={url} isFluid isRequired isDisabled={pending}
            onChange={(event) => setUrl(event.target.value)}
            htmlAttributes={{ id: 'connection-url', name: 'connection-url', autoComplete: 'off', spellCheck: false }}
            helpText="Aura: neo4j+s://… · Local: neo4j://localhost:7687" />
          <TextInput label="Database (optional)" value={database} isFluid isDisabled={pending}
            onChange={(event) => setDatabase(event.target.value)}
            htmlAttributes={{ id: 'connection-database', name: 'connection-database', autoComplete: 'off', spellCheck: false }}
            helpText="Leave blank to use your default database." />
          <TextInput label="Username" value={username} isFluid isRequired isReadOnly={pending}
            onChange={(event) => setUsername(event.target.value)}
            htmlAttributes={{ id: 'connection-username', name: 'username', autoComplete: 'username', autoCapitalize: 'none', spellCheck: false }} />
          <TextInput label="Password" value={password} isFluid isRequired isReadOnly={pending}
            onChange={(event) => setPassword(event.target.value)}
            htmlAttributes={{ id: 'connection-password', name: 'password', type: 'password', autoComplete: 'current-password' }}
            helpText="Your password manager can offer to save or fill your credentials." />
          {validation && <p role="alert" className="form-error">{validation}</p>}
          {!validation && problem && <Banner variant="danger" isAlert>
            <Banner.Header>Connection failed</Banner.Header>
            <Banner.Description><p>{problem.message}</p>{problem.code && <p className="error-code">{problem.code}</p>}<p>{problem.hint}</p></Banner.Description>
          </Banner>}
          <p className="connection-note">URL and database are remembered in this browser. Connection verification only reads from your database. This version requires Neo4j 2025.06+ and Cypher 25.</p>
        </div></Dialog.Content>
        <Dialog.Actions>
          <OutlinedButton onClick={onCancel}>{pending ? 'Cancel connection' : 'Cancel'}</OutlinedButton>
          <FilledButton type="submit" isLoading={pending} isDisabled={pending} loadingMessage="Verifying connection">{pending ? 'Connecting…' : 'Connect'}</FilledButton>
        </Dialog.Actions>
      </form>
    </Dialog>
  );
}
