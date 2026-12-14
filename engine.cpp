#include <iostream>
#include <vector>
#include <chrono>
#include <map>
#include <random>
#include <pam/pam.h>
#include <cpam/cpam.h>
struct Entry {using key_t=size_t; using val_t=size_t;static bool comp(size_t a,size_t b){return a<b;}};
using P=pam_map<Entry>;
using C=cpam::diff_encoded_map<Entry,32>;
#include <cstring>
#ifdef __APPLE__
#include <CommonCrypto/CommonDigest.h>
#else
extern "C" unsigned char *SHA256(const unsigned char *,size_t,unsigned char *);
#define CC_SHA256(a,b,c) SHA256((const unsigned char*)(a),b,c)
#endif
#include <array>
#include <atomic>
#include <algorithm>
#include <sstream>
using namespace std;
using Clock=chrono::steady_clock;
using Hash=array<unsigned char,32>;
double elapsed(Clock::time_point t){return chrono::duration<double,milli>(Clock::now()-t).count();}
int main(){
 ios::sync_with_stdio(false);cin.tie(nullptr);
 size_t n,seed,count,custom;if(!(cin>>n>>seed>>count>>custom)||n<2||(n&(n-1))||count>(custom?5000:n/2)||n>131072)return 1;
 vector<string> ids(n);vector<size_t> v(n),pos(n);
 parlay::sequence<P::E>a(n);parlay::sequence<C::E>b(n);
 for(size_t i=0;i<n;i++){if(!(cin>>ids[i]>>v[i]))return 2;a[i]={i,v[i]};b[i]={i,v[i]};pos[i]=i;}
 mt19937 gen(seed);shuffle(pos.begin(),pos.end(),gen);
 P p(a);C c(b);
 size_t nw=parlay::num_workers();vector<atomic<size_t>> work(nw);for(auto&x:work)x=0;
 // A wave touches each rank at most once. Every dependency on either
 // endpoint advances its next wave, preserving submitted order per account.
 struct Tx{size_t from,to,amount;};
 vector<vector<Tx>> waves;
 vector<size_t> next(n),changed;
 auto t=Clock::now();
 for(size_t k=0;k<count;k++){
  Tx tx{};
  if(custom){
   if(!(cin>>tx.from>>tx.to>>tx.amount)||tx.from>=n||tx.to>=n||tx.from==tx.to||!tx.amount)return 5;
  }else tx={pos[2*k],pos[2*k+1],min(size_t(1+(k*7919+seed)%10000),v[pos[2*k]])};
  size_t wave=max(next[tx.from],next[tx.to]);
  if(wave==waves.size())waves.emplace_back();
  waves[wave].push_back(tx);
  next[tx.from]=next[tx.to]=wave+1;
 }
 atomic<bool> valid{true};
 for(const auto &wave:waves){
  parlay::parallel_for(0,wave.size(),[&](size_t k){
    auto [i,j,amt]=wave[k];
    if(v[i]<amt||v[j]>SIZE_MAX-amt){valid=false;return;}
    v[i]-=amt;v[j]+=amt;
    work[parlay::worker_id()]++;
  },custom?1:32);
  if(!valid)return 6;
 }
 for(size_t i=0;i<n;i++)if(next[i])changed.push_back(i);
 parlay::sequence<P::E>pa(changed.size());parlay::sequence<C::E>ca(changed.size());
 parlay::parallel_for(0,changed.size(),[&](size_t k){
   size_t i=changed[k];pa[k]={i,v[i]};ca[k]={i,v[i]};
 },64);
  double prep=elapsed(t);t=Clock::now();
 P p2=count?P::multi_insert(p,pa):p;
 double pm=elapsed(t);t=Clock::now();
 C c2=count?C::multi_insert(c,ca):c;
 double cm=elapsed(t);t=Clock::now();
 vector<Hash> h(2*n);atomic<bool> ok{true};
 parlay::parallel_for(0,n,[&](size_t i){
 auto x=p2.find(i),y=c2.find(i);
 if(!x||!y||*x!=v[i]||*y!=v[i]||p.find(i)!=P::maybe_V{get<1>(a[i])}||c.find(i)!=P::maybe_V{get<1>(a[i])})ok=false;
 auto s="BIFOLD/1|"+ids[i]+"|"+to_string(v[i]);
 CC_SHA256(s.data(),s.size(),h[n+i].data());
 },64);
 if(!ok)return 4;
 for(size_t layer=n/2;layer;layer/=2)parlay::parallel_for(layer,2*layer,[&](size_t i){
 unsigned char input[65]={1};memcpy(input+1,h[i*2].data(),32);memcpy(input+33,h[i*2+1].data(),32);CC_SHA256(input,65,h[i].data());
 },64);
 double check=elapsed(t);
 cout<<"{\"waves\":"<<waves.size()<<",\"touched\":"<<changed.size()<<",\"prepare\":"<<prep<<",\"pam\":"<<pm<<",\"cpam\":"<<cm<<",\"check\":"<<check<<",\"plain\":"<<sizeof(P::node)*n<<",\"packed\":"<<c2.size_in_bytes([](auto const&){return size_t(0);})<<",\"workers\":[";
 for(size_t i=0;i<nw;i++)cout<<(i?",":"")<<work[i];
 cout<<"],\"balances\":[";for(size_t i=0;i<n;i++)cout<<(i?",":"")<<'"'<<v[i]<<'"';
 cout<<"],\"hashes\":[null";const char* hex="0123456789abcdef";
 for(size_t i=1;i<2*n;i++){cout<<",\"";for(auto x:h[i])cout<<hex[x>>4]<<hex[x&15];cout<<'"';}
 cout<<"]}";
}
