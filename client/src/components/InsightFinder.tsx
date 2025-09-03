import {
  Box,
  Paper,
  Typography,
  TextField,
  IconButton,
  InputAdornment,
  CircularProgress,
  Fade,
} from '@mui/material';
import SendIcon from '@mui/icons-material/Send';
import { useState, useRef, useEffect } from 'react';
import axios from 'axios'
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

type Message = { role: 'user' | 'assistant' | 'loading'; text: string };

export default function InsightFinder() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;
    
    const userMessage = input.trim();
    const newMessages = [...messages, { role: 'user', text: userMessage }];
    setMessages(newMessages);
    setInput('');
    setIsLoading(true);

    // Add loading message
    const loadingMessages = [...newMessages, { role: 'loading', text: 'Analyzing your request...' }];
    setMessages(loadingMessages);

    try {
      const response = await axios.post('/api/query', { query: userMessage });
      
      // Remove loading message and add assistant response
      setMessages([...newMessages, { role: 'assistant', text: response.data.result }]);
    } catch (error) {
      console.log('Error sending the query', error);
      // Remove loading message and add error response
      setMessages([...newMessages, { role: 'assistant', text: 'Sorry, I encountered an error processing your request. Please try again.' }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFindPatterns = async () => {
    if (isLoading) return;
    
    const userQuery = 'Find patterns between meals and symptoms.';
    const newMessages = [...messages, { role: 'user', text: userQuery }];
    setMessages(newMessages);
    setIsLoading(true);

    // Add loading message
    const loadingMessages = [...newMessages, { role: 'loading', text: 'Analyzing patterns in your meal data...' }];
    setMessages(loadingMessages);

    try {
      const response = await fetch('/api/find-patterns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      
      const assistantReply = await response.json();
      
      // Remove loading message and add assistant response
      setMessages([...newMessages, { role: 'assistant', text: assistantReply.text }]);
    } catch (error) {
      console.log('Error finding patterns', error);
      // Remove loading message and add error response
      setMessages([...newMessages, { role: 'assistant', text: 'Sorry, I encountered an error analyzing patterns. Please try again.' }]);
    } finally {
      setIsLoading(false);
    }
  };

  // Scroll to bottom when new message appears
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <Box
      sx={{
        height: 'calc(90vh)', // full height minus AppBar
        display: 'flex',
        flexDirection: 'column',
        px: { xs: 1, sm: 3 },
        py: 2,
        bgcolor: '#f5f5f5',
      }}
    >
      <Typography variant="h5" fontWeight="bold" mb={2}>
        Insight Finder
      </Typography>

      <Paper
        elevation={3}
        sx={{
          flexGrow: 1,
          overflowY: 'auto',
          p: 2,
          borderRadius: 1,
          bgcolor: '#fff',
        }}
      >
        {messages.map((msg, idx) => (
          <Box
            key={idx}
            sx={{
              display: 'flex',
              justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
              mb: 1,
            }}
          >
            <Fade in={true} timeout={300}>
            <Box
              sx={{
                px: 2,
                py: 1,
                borderRadius: 2,
                maxWidth: '70%',
                bgcolor: msg.role === 'user'
                  ? 'primary.light'
                  : msg.role === 'loading'
                    ? 'grey.100'
                    : 'grey.200',
                color: msg.role === 'user' ? 'primary.contrastText' : 'text.primary',
                // ⬇️ Let block elements (p, ul, h3) size themselves
                display: 'block',
                border: msg.role === 'loading' ? '1px dashed #ccc' : 'none',
                // Good default for long tokens
                wordBreak: 'break-word',
              }}
            >
              {msg.role === 'loading' ? (
                <>
                  <CircularProgress size={16} sx={{ color: 'primary.main', mr: 1 }} />
                  <Typography variant="body2" sx={{ fontStyle: 'italic' }}>
                    {msg.text}
                  </Typography>
                </>
              ) : msg.role === 'assistant' ? (
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    h1: (props) => <Typography variant="h6" fontWeight={700} gutterBottom {...props} />,
                    h2: (props) => <Typography variant="subtitle1" fontWeight={700} gutterBottom {...props} />,
                    h3: (props) => <Typography variant="subtitle2" fontWeight={700} gutterBottom {...props} />,
                    p:   (props) => <Typography variant="body2" gutterBottom {...props} />,
                    strong: (props) => <strong {...props} />,
                    em:     (props) => <em {...props} />,
                    ul:  (props) => <Box component="ul" sx={{ pl: 3, mb: 1 }} {...props} />,
                    ol:  (props) => <Box component="ol" sx={{ pl: 3, mb: 1 }} {...props} />,
                    li:  (props) => <Box component="li" sx={{ mb: 0.5 }} {...props} />,
                    code: ({inline, children, ...p}) =>
                      inline ? (
                        <Box
                          component="code"
                          sx={{ px: 0.5, py: 0.25, bgcolor: 'grey.100', borderRadius: 0.5, fontFamily: 'monospace' }}
                          {...p}
                        >
                          {children}
                        </Box>
                      ) : (
                        <Box
                          component="pre"
                          sx={{ p: 1.5, bgcolor: 'grey.100', borderRadius: 1, overflowX: 'auto' }}
                          {...p}
                        >
                          <code>{children}</code>
                        </Box>
                      ),
                    hr: (props) => <Box component="hr" sx={{ my: 1.5, borderColor: 'grey.300' }} {...props} />,
                  }}
                >
                  {msg.text}
                </ReactMarkdown>
              ) : (
                // user bubble stays simple
                <Typography variant="body2">{msg.text}</Typography>
              )}
            </Box>
            </Fade>
          </Box>
        ))}
        <div ref={chatBottomRef} />
      </Paper>

      <Box mt={2} display="flex" gap={1} flexDirection={{ xs: 'column', sm: 'row' }}>
        <TextField
          fullWidth
          variant="outlined"
          placeholder="Ask a question about your meals..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSend();
          }}
          disabled={isLoading}
          InputProps={{
            endAdornment: (
              <InputAdornment position="end">
                <IconButton onClick={handleSend} disabled={!input.trim() || isLoading}>
                  {isLoading ? (
                    <CircularProgress size={20} />
                  ) : (
                    <SendIcon color="primary" />
                  )}
                </IconButton>
              </InputAdornment>
            ),
          }}
        />

        <Box>
          <IconButton
            sx={{
              height: '100%',
              px: 2,
              bgcolor: isLoading ? 'grey.400' : 'primary.main',
              color: '#fff',
              borderRadius: 1,
              '&:hover': {
                bgcolor: isLoading ? 'grey.400' : 'primary.dark',
              },
              cursor: isLoading ? 'not-allowed' : 'pointer',
            }}
            onClick={handleFindPatterns}
            disabled={isLoading}
          >
            {isLoading ? (
              <CircularProgress size={20} sx={{ color: 'white' }} />
            ) : (
              <Typography variant="button">Find Patterns</Typography>
            )}
          </IconButton>
        </Box>
      </Box>
    </Box>
  );
}
