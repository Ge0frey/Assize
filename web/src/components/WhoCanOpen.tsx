import type { Hex } from "viem";
import { EXAMPLE_REFERENCES } from "@/lib/example";
import { Sealed } from "./Sealed";
import { Chip } from "./Text";

type Cell = string | { locked: string; reference: Hex };
const locked = (reference: Hex, text = "Locked"): Cell => ({ locked: text, reference });

/** Who can open what. Open cells say so in words; locked ones are stripes. */
export function WhoCanOpen({ inspector = false, references }: { inspector?: boolean; references?: Hex[] }) {
  const all = references?.length ? references : Object.values(EXAMPLE_REFERENCES);
  const reference = (i: number) => all[i % all.length]!;
  const readers = ["Supplier", "That customer", ...(inspector ? ["Its inspector"] : []), "Everyone else"];
  const rows: { value: string; cells: [Cell, Cell, Cell, Cell] }[] = [
    { value: "Price, promise, order", cells: ["Opens", "Opens", "Opens", locked(reference(0))] },
    { value: "Refund, and “in full”", cells: ["Can work it out", "Opens", "Opens", locked(reference(1))] },
    {
      value: "Lowest price of the period",
      cells: [
        "Knows it",
        locked(reference(2), "Only through its own refund"),
        locked(reference(3), "Only through that refund"),
        locked(reference(4)),
      ],
    },
    { value: "Every refund paid in full?", cells: ["Yes or no", "Yes or no", "Yes or no", "Yes or no"] },
  ];
  return (
    <table className="matrix">
      <thead>
        <tr>
          <th scope="col">Value</th>
          {readers.map((reader) => (
            <th scope="col" key={reader}>
              {reader}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ value, cells }) => (
          <tr key={value}>
            <th scope="row">{value}</th>
            {cells
              .filter((_, i) => inspector || i !== 2)
              .map((cell, i) =>
                typeof cell === "string" ? (
                  <td key={i} data-label={readers[i]}>
                    {cell}
                  </td>
                ) : (
                  <Sealed as="td" key={i} reference={cell.reference} data-label={readers[i]}>
                    <Chip>{cell.locked}</Chip>
                  </Sealed>
                ),
              )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
