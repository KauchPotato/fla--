import turingParser from './engine/parser';

export const Parser = () => {
  let input!: HTMLTextAreaElement;

  const parse = () => {
    const result = turingParser(input.value);
    console.log(result);
  };

  return (
    <>
      <textarea
        ref={input}
        rows={20}
        cols={80}
        placeholder="Enter Turing machine code..."
      />

      <button onClick={parse}>
        Parse
      </button>
    </>
  );
};