export function Save(p: { name: string }) {
  return (
    <button title="Save" className="p-2 text-red-500 hover:bg-white" data-testid="save">
      {/* a note */}
      Save {p.name}
      <Field label="Name" placeholder="Your name" />
    </button>
  );
}
export const Button = styled.button`
  color: red;
  padding: 4px;
`;
