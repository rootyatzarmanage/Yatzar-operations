type Props = {
  name: string;
  color: string;
  size?: "sm" | "md";
};

export default function TagBadge({ name, color, size = "md" }: Props) {
  return (
    <span
      className={`inline-flex max-w-48 items-center truncate rounded-full border font-medium ${
        size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"
      }`}
      style={{
        color,
        backgroundColor: `${color}1A`,
        borderColor: `${color}55`,
      }}
      title={name}
    >
      {name}
    </span>
  );
}
