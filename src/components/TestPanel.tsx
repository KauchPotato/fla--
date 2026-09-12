export default function TestPanel() {
  return (
    <div class="flex flex-col h-full bg-white">
      <form>
        <textarea></textarea>
      </form>
      <div class="flex items-center gap-2 px-3 py-2 bg-[#f1f3f5] border-b border-[#ddd]">
        <button class="px-3 py-1.5 bg-[#007bff] text-white border border-[#007bff] rounded cursor-pointer text-[13px] hover:bg-[#0069d9] transition-colors disabled:bg-[#6c757d] disabled:border-[#6c757d] disabled:cursor-not-allowed">
          {"Run Tests"}
        </button>
      </div>

      <div class="flex-1 overflow-y-auto p-2 space-y-2"></div>
    </div>
  );
}
