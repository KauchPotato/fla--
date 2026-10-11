import Editor from "~/components/Editor";

// Today's generated build puzzle. The `daily` flag is what makes the editor load
// the puzzle from `/api/daily/today` instead of a file or a catalog problem: the
// statement, the starter and the public cases are already the server's public
// projection of the daily row, so there is nothing else to fetch and nothing to
// leak.
export default function DailyBuildPage() {
  return <Editor daily />;
}
