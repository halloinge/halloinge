import type { Instruction } from "@/store/everydayApi";
export type IllustratedEntry = Instruction & { image?: string };

export const recipes: IllustratedEntry[] = [
  {
    title: "Apfelporridge",
    image: "porridge",
    ingredients: ["4 EL Haferflocken", "200 ml Milch", "½ Apfel", "Zimt"],
    steps: [
      {
        text: "Für eine Portion brauchen Sie vier Esslöffel Haferflocken, 200 ml Milch, einen halben Apfel und etwas Zimt.",
      },
      {
        text: "Waschen Sie den Apfel, entfernen Sie das Kerngehäuse und schneiden Sie das Fruchtfleisch in kleine Stücke.",
      },
      {
        text: "Geben Sie Haferflocken, Milch und Apfelstücke in einen Topf. Lassen Sie alles unter Rühren aufkochen.",
      },
      { text: "Bei schwacher Hitze fünf Minuten köcheln lassen. Dabei immer wieder umrühren.", minutes: 5 },
      {
        text: "Schalten Sie den Herd aus. Füllen Sie den Brei in eine Schüssel und streuen Sie etwas Zimt darüber.",
      },
    ],
  },
  {
    title: "Tomatenbrot",
    image: "toast",
    ingredients: ["1 Scheibe Brot", "2 EL Frischkäse", "1 Tomate", "Schnittlauch"],
    steps: [
      {
        text: "Legen Sie eine Scheibe Brot, zwei Esslöffel Frischkäse, eine Tomate und etwas Schnittlauch bereit.",
      },
      {
        text: "Waschen Sie die Tomate und den Schnittlauch. Schneiden Sie die Tomate in Scheiben und den Schnittlauch in kleine Röllchen.",
      },
      {
        text: "Bestreichen Sie das Brot mit Frischkäse. Legen Sie die Tomatenscheiben darauf und streuen Sie den Schnittlauch darüber.",
      },
    ],
  },
  {
    title: "Gurkensalat",
    image: "salad",
    ingredients: ["½ Gurke", "3 EL Naturjoghurt", "Zitronensaft", "Dill", "Salz"],
    steps: [
      {
        text: "Sie brauchen eine halbe Gurke, drei Esslöffel Naturjoghurt, etwas Zitronensaft, Dill und eine Prise Salz.",
      },
      {
        text: "Waschen Sie die Gurke und den Dill. Schneiden Sie die Gurke in dünne Scheiben und hacken Sie den Dill.",
      },
      { text: "Verrühren Sie Joghurt, Zitronensaft, Dill und Salz in einer Schüssel." },
      {
        text: "Heben Sie die Gurkenscheiben unter. Lassen Sie den Salat zehn Minuten im Kühlschrank ziehen.",
        minutes: 10,
      },
      { text: "Rühren Sie den Salat noch einmal um. Guten Appetit!" },
    ],
  },
];
