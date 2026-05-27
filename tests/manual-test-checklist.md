# ModLensAI - Manual Testing Checklist

## Prerequisites
- [ ] App installed on test subreddit (r/ModLensTest or similar)
- [ ] Gemini API key configured in .env
- [ ] Running with `npm run dev`

## Test 1: Post Summary Flow
1. [ ] Create a test post with 500+ words
2. [ ] Include some slang terms (OP, TLDR, AMA)
3. [ ] Include slightly hostile language
4. [ ] Click "..." menu on post → Select "ModLens-AI"
5. [ ] Verify: Loading skeleton appears
6. [ ] Verify: Progress indicator shows steps
7. [ ] Verify: Summary appears in correct language
8. [ ] Verify: Hostility score is reasonable
9. [ ] Verify: Slang terms detected and expandable
10. [ ] Verify: Language dropdown changes summary language

## Test 2: Comment Summary Flow
1. [ ] Create a comment with replies
2. [ ] Include slang in replies
3. [ ] Click "..." on comment → Select "ModLens-AI"
4. [ ] Verify: Comment summary appears
5. [ ] Verify: Replies summary appears
6. [ ] Verify: Slang from replies detected

## Test 3: Moderation Actions
1. [ ] Test "Approve" button
   - [ ] Click Approve on a post
   - [ ] Verify: Success toast appears
   - [ ] Verify: Post status changes (if visible)
2. [ ] Test "Delete & Warn"
   - [ ] Click Delete & Warn
   - [ ] Verify: Warning box appears
   - [ ] Type custom warning message
   - [ ] Click "Send & Delete"
   - [ ] Verify: Success message
3. [ ] Test "Auto-generate" warning
   - [ ] Click Delete & Warn
   - [ ] Click "Auto-generate"
   - [ ] Verify: AI generates contextual warning
4. [ ] Test "Delete Silently"
   - [ ] Click Delete Silently
   - [ ] Verify: Confirmation dialog
   - [ ] Confirm and verify deletion

## Test 4: Multi-Language Support
1. [ ] Change language to Spanish
2. [ ] Summarize same post
3. [ ] Verify: Summary is in Spanish
4. [ ] Test French and Portuguese
5. [ ] Verify: Slang definitions adapt to language

## Test 5: Error Handling
1. [ ] Temporarily remove Gemini API key
2. [ ] Summarize a post
3. [ ] Verify: Fallback summary works
4. [ ] Verify: No crash, clear error message
5. [ ] Test with very long posts (10,000+ words)
6. [ ] Test with empty/minimal content

## Test 6: Caching
1. [ ] Summarize a post
2. [ ] Summarize same post again
3. [ ] Check console: "Cache hit" message
4. [ ] Verify: Second load is faster

## Test 7: Analytics
1. [ ] Perform several summaries and actions
2. [ ] Visit /api/analytics
3. [ ] Verify: Stats are tracking correctly

## Test 8: Responsive Design
1. [ ] Test on desktop browser
2. [ ] Resize browser to mobile width
3. [ ] Verify: Layout adapts properly
4. [ ] Test on actual mobile device if possible

## Test 9: Edge Cases
1. [ ] Test with deleted post
2. [ ] Test with removed comment
3. [ ] Test with non-moderator user (should show error)
4. [ ] Test rapid successive requests
5. [ ] Test with special characters in content