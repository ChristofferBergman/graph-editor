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
  onConnect: (input: ConnectionInput) => void;
  onCancel: () => void;
}
export function ConnectionDialog({ details, pending, problem, onConnect, onCancel }: Props) {
  const [url, setUrl] = useState(details.url);
  const [database, setDatabase] = useState(details.database);
  const [username, setUsername] = useState(details.username);
  const [password, setPassword] = useState('');
  const [validation, setValidation] = useState<string | null>(null);
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    try {
      const input = validateConnection({ url, database, username, password });
      setValidation(null);
      setPassword('');
      onConnect(input);
    } catch (error) {
      setValidation(error instanceof Error ? error.message : 'Check the connection fields.');
      setPassword('');
    }
  }
  return (
    <Dialog isOpen onClose={onCancel} size="small" htmlAttributes={{ 'aria-busy': pending }}>
      <Dialog.Header>Connect to Neo4j</Dialog.Header>
      <Dialog.Description>Connect directly to Aura or your self-managed instance.</Dialog.Description>
      <form onSubmit={submit} autoComplete="off">
        <Dialog.Content><div className="connection-fields">
          <TextInput label="Connection URL" value={url} isFluid isRequired isDisabled={pending}
            onChange={(event) => setUrl(event.target.value)}
            htmlAttributes={{ id: 'connection-url', autoComplete: 'off', spellCheck: false }}
            helpText="Aura: neo4j+s://… · Local: neo4j://localhost:7687" />
          <TextInput label="Database (optional)" value={database} isFluid isDisabled={pending}
            onChange={(event) => setDatabase(event.target.value)}
            htmlAttributes={{ id: 'connection-database', autoComplete: 'off', spellCheck: false }}
            helpText="Leave blank to use your default database." />
          <TextInput label="Username" value={username} isFluid isRequired isDisabled={pending}
            onChange={(event) => setUsername(event.target.value)}
            htmlAttributes={{ id: 'connection-username', autoComplete: 'off', autoCapitalize: 'none', spellCheck: false }} />
          <TextInput label="Password" value={password} isFluid isRequired isDisabled={pending}
            onChange={(event) => setPassword(event.target.value)}
            htmlAttributes={{ id: 'connection-password', type: 'password', autoComplete: 'off' }}
            helpText="Used in memory for this connection. Enter it again to reconnect." />
          {validation && <p role="alert" className="form-error">{validation}</p>}
          {!validation && problem && <Banner variant="danger" isAlert>
            <Banner.Header>Connection failed</Banner.Header>
            <Banner.Description><p>{problem.message}</p>{problem.code && <p className="error-code">{problem.code}</p>}<p>{problem.hint}</p></Banner.Description>
          </Banner>}
          <p className="connection-note">Connection verification only reads from your database. This version requires Neo4j 2025.06+ and Cypher 25.</p>
        </div></Dialog.Content>
        <Dialog.Actions>
          <OutlinedButton onClick={onCancel}>{pending ? 'Cancel connection' : 'Cancel'}</OutlinedButton>
          <FilledButton type="submit" isLoading={pending} isDisabled={pending} loadingMessage="Verifying connection">{pending ? 'Connecting…' : 'Connect'}</FilledButton>
        </Dialog.Actions>
      </form>
    </Dialog>
  );
}
