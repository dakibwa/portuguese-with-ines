/**
 * A student's profile as it reads. It is kept as plain text, so she can type
 * anything into it: a short line with others beneath it is their heading.
 * `data-end` is where each line ends in that text, for the cursor to land on
 * the line she presses.
 */
export function ProfileText({ text }: { text: string }) {
  const parts: { line: string; end: number }[][] = [[]];
  let end = 0;
  for (const line of text.split("\n")) {
    end += line.length;
    if (line.trim()) parts.at(-1)!.push({ line: line.trim(), end });
    else if (parts.at(-1)!.length) parts.push([]);
    end += 1;
  }
  return <div className="profile-text">
    {parts.filter((part) => part.length).map((part) => <div key={part[0].end}>
      {part.map(({ line, end: at }, index) => index === 0 && part.length > 1 && line.length <= 40 && !/[.,;!?…]$/.test(line)
        ? <h4 data-end={at} key={at}>{line}</h4>
        : <p data-end={at} key={at}>{line}</p>)}
    </div>)}
  </div>;
}
