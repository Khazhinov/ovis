/**
 * Whether a person's Codex can be used as it is set up, asked of Codex itself: `codex login status` knows OpenAI's sign-in alone, and
 * somebody may go by a provider of their own. What it answers of its settings has keys in it, as a provider's or those of a server of
 * tools: this reads it in the shell and says names alone, a line of JSON: `mcp`, the servers of tools there are, and `needs`, the
 * variable that the provider asks for where that is not set. It ends with 0, with 3 where a sign-in is missing, with 4 where that variable
 * is, and with 5 where Codex does not tell. By the `perl` that every Linux and Mac has.
 */
export const GOES = String.raw`use IPC::Open2; $SIG{ALRM} = sub { exit 5 }; $SIG{PIPE} = "IGNORE"; alarm 15; my ($out, $in);
my $s = qr/"(?:[^"\\]|\\.)*+"/s; our $o; $o = qr/\{(?:[^{}"]++|$s|(??{$o}))*+\}/s;
my $pid = eval { open2($out, $in, "codex", "app-server") } or exit 5; select($in); $| = 1; select(STDOUT);
sub asks { my ($id, $rest) = @_; print $in "{\"id\":\"$id\",$rest}\n"; while (my $l = <$out>) { next unless $l =~ /^\{"id":"$id"/; exit 5 if $l =~ /^\{"id":"$id","error"/; return $l } exit 5 }
sub each_in { my ($all) = @_; my @all; $all =~ s/^\{|\}$//gs; push @all, [$1, $2] while $all =~ /\G\s*,?\s*($s)\s*:\s*($o|null)/gc; return @all }
asks("i", "\"method\":\"initialize\",\"params\":{\"clientInfo\":{\"name\":\"ovis\",\"title\":\"Ovis\",\"version\":\"1\"},\"capabilities\":{\"experimentalApi\":true}}"); print $in "{\"method\":\"initialized\"}\n";
my $c = asks("c", "\"method\":\"config/read\",\"params\":{\"includeLayers\":false}"); my $a = asks("a", "\"method\":\"account/read\",\"params\":{\"refreshToken\":false}"); close $in; kill "TERM", $pid; waitpid $pid, 0;
my ($m) = $c =~ /"mcp_servers":($o)/; my ($by) = $c =~ /"model_provider":($s)/; my ($all) = $c =~ /"model_providers":($o)/; my $k;
if ($by && $all) { for (each_in($all)) { ($k) = $$_[1] =~ /"env_key":"(\w+)"/ if $$_[0] eq $by } }
undef $k if $k && length($ENV{$k} // ""); print "{\"type\":\"ovis\",\"mcp\":[", join(",", map { $$_[0] } $m ? each_in($m) : ()), "]", $k ? ",\"needs\":\"$k\"" : "", "}\n";
exit($a =~ /"requiresOpenaiAuth":false|"account":\{/ ? $k ? 4 : 0 : 3);
`;
