# auto-4pt-grid-font-generator

4pt 그리드 기반 텍스트 스타일 자동 생성 Figma 플러그인

## 기능

1. **JSON 생성**: 폰트/사이즈 선택 → 4pt 그리드 line-height 자동 계산 → JSON 출력
2. **Styles 등록**: 생성된 JSON을 피그마 Text Styles + Variables로 자동 등록
3. **JSON 다운로드**: 결과물을 파일로 저장

## 설치 & 빌드

```bash
bun install
bun run build
```

## 주의사항

피그마 플러그인 샌드박스는 최신 JS 문법 미지원:
- `?.` (Optional Chaining) ❌
- `??` (Nullish Coalescing) ❌

```typescript
// ❌ collection.modes[0]?.modeId
// ✅ collection.modes[0] && collection.modes[0].modeId
```
