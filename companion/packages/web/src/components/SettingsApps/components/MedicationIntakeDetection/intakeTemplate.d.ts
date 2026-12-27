declare module "virtual:intake-template" {
  const template: {
    files: Record<string, string>;
    sheetPath: string;
    before: string;
    after: string;
    range: string;
    cells: { column: string; style: string }[];
  };
  export default template;
}
