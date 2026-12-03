import { createContext } from 'react';

export const FieldContext = createContext<{
  controlId?: string;
  describedBy?: string;
  invalid?: boolean;
  required?: boolean;
}>({});
