export interface Task {
  name: string;
  goal: string;
  roles: { input: string[]; output: string[] };
  template: string;
  roleMappings: Record<string, string>;
  input?: object;
  output?: object;
}
