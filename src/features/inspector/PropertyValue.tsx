import { useState } from 'react';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import { propertyDisplay } from './propertyDisplay';

/** Full non-vector content is formatted only after an explicit request. */
export function PropertyValue({ value }: { value: unknown }) {
  const [expanded, setExpanded] = useState(false);
  const display = propertyDisplay(value, expanded ? Infinity : 400);
  return <>
    {(expanded || display.truncated) && <div><OutlinedButton size="small" htmlAttributes={{ 'aria-expanded': expanded }} onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : 'Show full value'}</OutlinedButton></div>}
    <span className="native-property">{display.text}</span>
  </>;
}
